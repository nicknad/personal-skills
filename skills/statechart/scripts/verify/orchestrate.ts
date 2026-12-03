// Engine orchestration for verify and replay: bounded child execution,
// independent engine runs, evidence aggregation, and the combined verdict.
//
// One engine's failure never stops the other: each adapter runs to its own
// verdict, and the combined status is computed from the per-engine statuses.

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runCoyote } from "../adapters/coyote/run.ts";
import { type ChildResult, ConfigurationError, type EngineKind, type RunOptions } from "../adapters/contract.ts";
import { runSpin } from "../adapters/spin/run.ts";
import { runTla } from "../adapters/tla/run.ts";
import {
  artifactOf,
  completeManifest,
  newManifest,
} from "../evidence/manifest.ts";
import {
  type CombinedResult,
  type EngineResult,
  type EngineKind as Kind,
  type PropertyComparison,
  combineStatuses,
} from "../evidence/types.ts";

export type VerifyOptions = {
  engine: "coyote" | "spin" | "both" | "tla";
  project?: string;
  test?: string;
  model?: string;
  spec?: string;
  configFile?: string;
  view?: string;
  iterations?: number;
  maxDepth?: number;
  memoryMb?: number;
  timeoutSeconds?: number;
  verbose?: boolean;
};

/** The wall-clock budget one engine may use, in milliseconds. */
const DEFAULT_TIMEOUT_SECONDS = 900;

type Runner = (file: string, args: string[], options?: RunOptions) => Promise<ChildResult>;

/** A child runner that captures output, tees it to a log, and kills the tree. */
const makeRunner = (options: {
  timeoutMs: number;
  engineLog: string;
  verbose: boolean;
  onKill: () => void;
}): Runner => {
  const killTree = (pid: number) => {
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore" });
      return;
    }
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      try {
        process.kill(pid, "SIGKILL");
      } catch {}
    }
  };
  return (file, args, runOptions = {}) =>
    new Promise<ChildResult>((resolve) => {
      const log: Buffer[] = [];
      if (runOptions.outputFile) fs.mkdirSync(path.dirname(runOptions.outputFile), { recursive: true });
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      let child;
      try {
        child = spawn(file, args, {
          cwd: runOptions.cwd,
          env: runOptions.env,
          detached: process.platform !== "win32",
          stdio: ["ignore", "pipe", "pipe"],
          windowsHide: true,
        });
      } catch (error) {
        resolve({
          status: null,
          signal: null,
          stdout: "",
          stderr: "",
          error: error instanceof Error ? error : new Error(String(error)),
        });
        return;
      }
      let error: Error | undefined;
      let settled = false;
      const pid = child.pid;
      const timer =
        pid === undefined
          ? undefined
          : setTimeout(() => {
              options.onKill();
              killTree(pid);
            }, options.timeoutMs);
      const sink = (chunks: Buffer[], stream: NodeJS.ReadableStream | null) => {
        if (!stream) return;
        stream.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          log.push(chunk);
          if (options.verbose) process.stderr.write(chunk);
        });
      };
      sink(out, child.stdout);
      sink(err, child.stderr);
      const finish = (status: number | null, signal: NodeJS.Signals | null) => {
        if (settled) return;
        settled = true;
        if (timer !== undefined) clearTimeout(timer);
        const text = Buffer.concat(log).toString("utf8");
        fs.mkdirSync(path.dirname(options.engineLog), { recursive: true });
        fs.appendFileSync(options.engineLog, text);
        if (runOptions.outputFile)
          fs.writeFileSync(
            runOptions.outputFile,
            `${Buffer.concat(out).toString("utf8")}${Buffer.concat(err).toString("utf8")}`,
          );
        resolve({
          status,
          signal,
          stdout: Buffer.concat(out).toString("utf8"),
          stderr: Buffer.concat(err).toString("utf8"),
          error,
        });
      };
      child.on("error", (e) => {
        error = e;
        if (child.pid === undefined) finish(null, null);
        else options.onKill();
      });
      child.on("close", (code, signal) => {
        if (signal) options.onKill();
        finish(code, signal);
      });
    });
};

const engineArgs = (options: VerifyOptions, engine: EngineKind): Record<string, unknown> => {
  switch (engine) {
    case "coyote":
      return {
        project: options.project,
        test: options.test,
        iterations: options.iterations,
        timeoutSeconds: options.timeoutSeconds,
        verbose: options.verbose,
      };
    case "spin":
      return {
        model: options.model,
        maxDepth: options.maxDepth,
        memoryMb: options.memoryMb,
        verbose: options.verbose,
      };
    case "tla":
      return {
        spec: options.spec,
        configFile: options.configFile,
        view: options.view,
        verbose: options.verbose,
      };
  }
};

const adapterOf = (engine: EngineKind) => {
  switch (engine) {
    case "coyote":
      return runCoyote;
    case "spin":
      return runSpin;
    case "tla":
      return runTla;
  }
};

/** Compare two engines at the aggregate level, without equating semantics. */
export const comparisonsOf = (engines: EngineResult[]): PropertyComparison[] | undefined => {
  if (engines.length < 2) return undefined;
  const relevant = engines.filter(
    (result) => result.evidence.status === "verified" || result.evidence.status === "counterexample-found",
  );
  if (relevant.length < 2) return undefined;
  const kinds = relevant.map((result) => result.evidence.engine).join(" and ");
  const agree = new Set(relevant.map((result) => result.evidence.status)).size === 1;
  return [
    {
      propertyId: "overall-verdict",
      description: `${kinds} ${agree ? "agree" : "disagree"} on whether a counterexample exists.`,
      perEngine: relevant.map((result) => ({
        engine: result.evidence.engine as Kind,
        status:
          result.evidence.status === "counterexample-found" ? ("violated" as const) : ("passed" as const),
      })),
      agree,
      note: agree
        ? undefined
        : "The engines disagree, which is expected when the abstraction omits a real-world detail the implementation hits, or the implementation differs from its model. Read both engines' assumptions before trusting either side.",
    },
  ];
};

export const orchestrate = async (input: {
  options: VerifyOptions;
  /** Directory the engine's raw artifacts are published under. */
  artifactRoot: string;
  /** Scratch directory for engine work that is not published. */
  workRoot: string;
  orchestrationLog: string;
  replayTrace?: string;
}): Promise<CombinedResult> => {
  const { options } = input;
  const engines: EngineKind[] =
    options.engine === "both" ? ["coyote", "spin"] : [options.engine];

  const inputs = [];
  if (options.project) inputs.push(artifactOf(options.project, "csproj"));
  if (options.model) inputs.push(artifactOf(options.model, "promela"));
  if (options.spec) inputs.push(artifactOf(options.spec, "tla"));
  if (options.configFile) inputs.push(artifactOf(options.configFile, "tlc-config"));
  if (options.view) inputs.push(artifactOf(options.view, "view"));
  if (input.replayTrace) inputs.push(artifactOf(input.replayTrace, "trace"));

  const manifest = newManifest({
    engines: engines as Kind[],
    inputs,
    configuration: {
      subcommand: input.replayTrace ? "replay" : "verify",
      ...Object.fromEntries(Object.entries(options).filter(([, value]) => value !== undefined)),
    },
  });

  const results: EngineResult[] = [];
  fs.mkdirSync(path.dirname(input.orchestrationLog), { recursive: true });
  for (const engine of engines) {
    const engineLog = path.join(path.dirname(input.orchestrationLog), "engine.log");
    fs.mkdirSync(path.dirname(engineLog), { recursive: true });
    let timedOut = false;
    const runner = makeRunner({
      timeoutMs: (options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS) * 1000,
      engineLog,
      verbose: options.verbose === true,
      onKill: () => {
        timedOut = true;
      },
    });
    const artifactDir = path.join(input.artifactRoot, engine);
    fs.mkdirSync(artifactDir, { recursive: true });
    const workDir = fs.mkdtempSync(path.join(input.workRoot, `statechart-${engine}-`));
    const logLine = (line: string) => {
      fs.appendFileSync(input.orchestrationLog, `${new Date().toISOString()} ${line}\n`);
    };
    const args = { ...engineArgs(options, engine), trace: input.replayTrace };
    try {
      const result = await adapterOf(engine)({
        args,
        artifactDir,
        workDir,
        run: runner,
        log: logLine,
      });
      if (timedOut) {
        result.evidence.status = "inconclusive";
        result.evidence.diagnostics.push({
          severity: "warning",
          message: `The engine was stopped after its ${options.timeoutSeconds ?? DEFAULT_TIMEOUT_SECONDS} second budget, so the run is incomplete.`,
        });
      }
      results.push(result);
    } catch (error) {
      const status = error instanceof ConfigurationError ? "configuration-error" : "tool-error";
      results.push({
        evidence: {
          engine: engine as Kind,
          status,
          assumptions: [],
          limitations: [`${engine} did not complete, so nothing about its input was checked.`],
          properties: [],
          diagnostics: [
            {
              severity: "error",
              message: error instanceof Error ? error.message : String(error),
            },
          ],
        },
        provenance: {},
        artifacts: [],
      });
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  }

  const overall = combineStatuses(results.map((result) => result.evidence.status));
  return {
    manifest: completeManifest(manifest),
    engines: results,
    comparisons: comparisonsOf(results),
    overall,
  };
};

/** The default scratch parent for engine work directories. */
export const defaultWorkRoot = (): string =>
  fs.mkdtempSync(path.join(os.tmpdir(), "statechart-verify-"));
