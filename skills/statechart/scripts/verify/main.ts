// The entry point for the verify, replay, and doctor subcommands.
//
// verify and replay reuse the legacy staging discipline: a stage folder beside
// the destination, a detached worker that writes only into it, a janitor that
// kills the worker's process tree and removes scratch folders, and an atomic
// rename of the finished output. doctor reports in-process and installs
// nothing.

import { type ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { killGroup } from "../kill.ts";
import { messageOf } from "../run.ts";
import {
  DOCTOR_USAGE,
  REPLAY_USAGE,
  VERIFY_USAGE,
  type ReplayCommand,
  type VerifyCommand,
  parseDoctor,
  parseReplay,
  parseVerify,
} from "./cli.ts";
import { runDoctor } from "./doctor.ts";

export type SubcommandHooks = {
  stopSignal: () => NodeJS.Signals | undefined;
  stopped: Promise<void>;
};

const codeOf = (error: unknown) =>
  error instanceof Error && "code" in error ? (error.code as string | undefined) : undefined;

/** A quick probe runner for doctor, bounded and captured. */
const probe = (file: string, args: string[]): Promise<{ stdout: string; stderr: string; error?: Error; status: number | null }> =>
  new Promise((resolve) => {
    const child = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout?.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr?.on("data", (chunk: Buffer) => err.push(chunk));
    let error: Error | undefined;
    child.on("error", (e) => {
      error = e;
    });
    child.on("close", (status) =>
      resolve({
        status: error ? null : status,
        stdout: Buffer.concat(out).toString("utf8"),
        stderr: Buffer.concat(err).toString("utf8"),
        error,
      }),
    );
  });

/** Validate and resolve the destination folder, exactly as the legacy flow. */
const resolveOut = (out: string): { dest: string } => {
  let entries: string[] = [];
  let dest: string;
  try {
    entries = fs.readdirSync(out);
    dest = fs.realpathSync(out);
  } catch (error) {
    if (codeOf(error) !== "ENOENT")
      throw new Error(
        `${out} cannot be the output folder. ${messageOf(error)}. Pass --out with a new folder.`,
        { cause: error },
      );
    if (fs.lstatSync(out, { throwIfNoEntry: false }))
      throw new Error(
        `${out} cannot be the output folder. It is a broken link. Pass --out with a new folder.`,
        { cause: error },
      );
    dest = path.resolve(out);
  }
  if (entries.length)
    throw new Error(
      `${out} is not empty. It has ${entries.sort()[0]}. The command writes only to a new or empty folder. Pass --out with a new folder.`,
    );
  return { dest };
};

/** Run verify or replay through the staged worker, then publish atomically. */
const runStaged = async (
  sub: "verify" | "replay",
  parsed: VerifyCommand | ReplayCommand,
  hooks: SubcommandHooks,
): Promise<never> => {
  const out = parsed.out;
  const { dest } = resolveOut(out);

  let base = path.dirname(dest);
  while (!fs.existsSync(base)) base = path.dirname(base);
  const stage = fs.mkdtempSync(path.join(base, `.${path.basename(dest)}.statechart-`));
  const done = path.join(stage, "done");
  const workRoot = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-verify-"));
  const configPath = path.join(stage, "command.json");
  const keepTemp = parsed.keepTemp;
  fs.writeFileSync(
    configPath,
    `${JSON.stringify({ ...parsed, workRoot, keepTemp }, null, 2)}\n`,
  );

  let janitor: ChildProcess | undefined;
  let exitCode: number;
  try {
    const runtime = process.versions.deno
      ? ["run", "--quiet", "--no-prompt", "--allow-read", "--allow-write", "--allow-run", "--allow-env"]
      : process.execArgv;
    const worker = spawn(
      process.execPath,
      [...runtime, path.join(import.meta.dirname, "../worker.ts"), sub, stage, configPath],
      {
        detached: true,
        stdio: ["ignore", "inherit", "inherit"],
        env: { ...process.env, TMPDIR: workRoot, TEMP: workRoot, TMP: workRoot },
      },
    );
    const janitorDirs = [stage, ...(keepTemp ? [] : [workRoot])];
    janitor = spawn(
      process.execPath,
      [
        ...runtime,
        path.join(import.meta.dirname, "../janitor.ts"),
        String(worker.pid),
        ...janitorDirs,
      ],
      { detached: true, stdio: ["pipe", "ignore", "ignore"] },
    );
    const toJanitor = janitor.stdin;
    toJanitor?.on("error", () => {});
    const exited = new Promise<number>((resolve) =>
      worker.on("exit", (code) => {
        toJanitor?.write("exited\n");
        resolve(code ?? 2);
      }),
    );
    await Promise.race([hooks.stopped, exited]);
    const running = worker.exitCode === null && worker.signalCode === null;
    const groupOutlivesWorker = process.platform !== "win32";
    if (worker.pid !== undefined && (running || groupOutlivesWorker)) await killGroup(worker.pid);
    const verdict = await exited;
    const stop = hooks.stopSignal();
    if (stop) {
      console.error(`${stop} stopped the run, so the command wrote nothing.`);
      exitCode = 128 + os.constants.signals[stop];
    } else if (worker.signalCode) {
      console.error(`${worker.signalCode} killed the run, so the command wrote nothing.`);
      exitCode = 2;
    } else if ([0, 1, 2, 3].includes(verdict) && fs.existsSync(done)) {
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      try {
        fs.renameSync(done, dest);
      } catch (error) {
        if (codeOf(error) !== "ENOTEMPTY" && codeOf(error) !== "EEXIST") throw error;
        throw new Error(
          `${path.join(out, fs.readdirSync(dest).sort()[0])} appeared while the run executed, so the command wrote nothing. Pass --out with a new folder.`,
          { cause: error },
        );
      }
      const reportFile = path.join(dest, "report.md");
      if (fs.existsSync(reportFile)) process.stdout.write(fs.readFileSync(reportFile));
      console.log(`\nWrote ${out}`);
      exitCode = verdict;
    } else exitCode = 2;
  } finally {
    try {
      fs.rmSync(stage, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      if (!keepTemp)
        fs.rmSync(workRoot, {
          recursive: true,
          force: true,
          maxRetries: 10,
          retryDelay: 200,
        });
    } catch (error) {
      console.error(`Could not fully remove the scratch folders: ${messageOf(error)}`);
    }
    janitor?.kill("SIGKILL");
  }
  if (keepTemp)
    console.error(`Kept the engine scratch directory ${workRoot}.`);
  process.exit(exitCode);
};

/** Parse and run one subcommand; always exits. */
export const runSubcommand = async (
  sub: "verify" | "replay" | "doctor",
  args: string[],
  hooks: SubcommandHooks,
): Promise<never> => {
  if (sub === "doctor") {
    let command;
    try {
      command = parseDoctor(args);
    } catch (error) {
      console.error(`${messageOf(error)}\n\n${DOCTOR_USAGE}`);
      process.exit(2);
    }
    console.log(await runDoctor(command.engine, probe));
    process.exit(0);
  }
  try {
    const parsed =
      sub === "verify" ? parseVerify(args) : parseReplay(args);
    return runStaged(sub, parsed, hooks);
  } catch (error) {
    const usage = sub === "verify" ? VERIFY_USAGE : REPLAY_USAGE;
    console.error(`${messageOf(error)}\n\n${usage}`);
    process.exit(2);
  }
};
