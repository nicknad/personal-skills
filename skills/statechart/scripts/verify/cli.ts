// Command parsing for the verify, replay, and doctor subcommands.
//
// The legacy positional TLA+ and Lean invocations are parsed by
// statechart.ts; this module owns only the new subcommand surface.

import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";

export type EngineSelection = "coyote" | "spin" | "both" | "tla";

export type VerifyCommand = {
  sub: "verify";
  engine: EngineSelection;
  /** Coyote: the .csproj of the test project to run under Coyote. */
  project?: string;
  /** Coyote: the [Test] method suffix to select, when the assembly has many. */
  test?: string;
  /** Spin: the .pml model to verify. */
  model?: string;
  /** TLA+: the .tla spec. */
  spec?: string;
  /** TLA+: the TLC config; default SPEC.cfg beside the spec. */
  configFile?: string;
  /** TLA+: the view module. */
  view?: string;
  /** Coyote: the iteration budget. */
  iterations?: number;
  /** Spin: the search depth budget. */
  maxDepth?: number;
  /** Spin: the memory budget in megabytes. */
  memoryMb?: number;
  /** Wall-clock budget for the whole engine execution, in seconds. */
  timeoutSeconds?: number;
  out: string;
  keepTemp: boolean;
  verbose: boolean;
};

export type ReplayCommand = {
  sub: "replay";
  engine: "coyote" | "spin";
  project?: string;
  model?: string;
  test?: string;
  trace: string;
  out: string;
  timeoutSeconds?: number;
  keepTemp: boolean;
  verbose: boolean;
};

export type DoctorCommand = {
  sub: "doctor";
  engine?: "coyote" | "spin" | "tla" | "lean";
};

export type Command = VerifyCommand | ReplayCommand | DoctorCommand;

export const VERIFY_USAGE = `Usage: statechart verify --engine ENGINE [options]

Runs one or more concurrency engines and reports a combined verdict.
  --engine coyote  Systematically test a .NET project with Microsoft Coyote.
  --engine spin    Exhaustively verify a Promela model with Spin.
  --engine both    Run Coyote and Spin and compare their results.
  --engine tla     Check a TLA+ spec with TLC (Java profile).
  --project FILE   Coyote: the .csproj of the test project. Never modified.
  --test NAME      Coyote: the [Test] method suffix to run, when there are many.
  --model FILE     Spin: the .pml model to verify.
  --spec FILE      TLA+: the .tla spec. --config FILE defaults to SPEC.cfg.
  --config FILE    TLA+: the TLC config.
  --view FILE      TLA+: the view module.
  --iterations N   Coyote: the per-test iteration budget. Default 100.
  --max-depth N    Spin: the search depth budget. Default 10000.
  --memory MB      Spin: the verifier memory budget in megabytes.
  --timeout SECS   Wall-clock budget for each engine's complete execution.
  --out DIR        Output folder. Must be new or empty. Default statechart-output.
  --keep-temp      Keep the engine scratch directory and print its path.
  --verbose        Print the engines' raw output as they run.
Exit code: 0 verified, 1 counterexample found, 2 configuration or tool error,
3 inconclusive, 130 or 143 when SIGINT or SIGTERM stops the run.`;

export const REPLAY_USAGE = `Usage: statechart replay --engine ENGINE [options]

Deterministically replays a counterexample a run preserved.
  --engine spin    Replay a Spin trail against its model.
  --engine coyote  Replay a Coyote bug trace against its assembly.
  --model FILE     Spin: the .pml model the trail came from.
  --project FILE   Coyote: the .csproj of the test project the trace came from.
  --test NAME      Coyote: the [Test] method suffix, when there are many.
  --trace FILE     The counterexample file a verify run preserved.
  --out DIR        Output folder. Must be new or empty.
  --timeout SECS   Wall-clock budget for the replay.
  --keep-temp      Keep the engine scratch directory and print its path.
  --verbose        Print the engine's raw output as it runs.
Exit code: 0 reproduced cleanly (no violation), 1 the counterexample
reproduced, 2 configuration or tool error, 3 inconclusive, 130 or 143 when
SIGINT or SIGTERM stops the run.`;

export const DOCTOR_USAGE = `Usage: statechart doctor [--engine ENGINE]

Reports which engine toolchains are available on this machine and what is
missing. No engine is required for the legacy TLA+, Lean, and verify commands
to parse: doctor only reports readiness.
  --engine coyote|spin|tla|lean   Check one engine. Default: all four.`;

const numberFlag = (flags: Record<string, unknown>, name: string): number | undefined => {
  const value = flags[name];
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n <= 0)
    throw new Error(`--${name} wants a positive whole number, not ${JSON.stringify(String(value))}.`);
  return n;
};

const existingFile = (flag: string, value: string, what: string): string => {
  if (!fs.existsSync(value))
    throw new Error(`Cannot find the ${what} ${value} from --${flag}.`);
  return value;
};

const parseCommon = (args: string[]) =>
  parseArgs({
    allowPositionals: true,
    options: {
      engine: { type: "string" },
      project: { type: "string" },
      test: { type: "string" },
      model: { type: "string" },
      spec: { type: "string" },
      config: { type: "string" },
      view: { type: "string" },
      iterations: { type: "string" },
      "max-depth": { type: "string" },
      memory: { type: "string" },
      timeout: { type: "string" },
      out: { type: "string" },
      trace: { type: "string" },
      "keep-temp": { type: "boolean" },
      verbose: { type: "boolean" },
    },
    args,
  });

export const parseVerify = (args: string[]): VerifyCommand => {
  const parsed = parseCommon(args);
  const flags = parsed.values as Record<string, unknown>;
  if (parsed.positionals.length)
    throw new Error(`statechart verify takes no positional arguments: ${parsed.positionals.join(" ")}.`);
  const engine = flags.engine;
  if (engine !== "coyote" && engine !== "spin" && engine !== "both" && engine !== "tla")
    throw new Error(
      `--engine wants coyote, spin, both, or tla${engine === undefined ? "" : `, not ${JSON.stringify(engine)}`}.`,
    );
  const command: VerifyCommand = {
    sub: "verify",
    engine,
    project: flags.project === undefined ? undefined : String(flags.project),
    test: flags.test === undefined ? undefined : String(flags.test),
    model: flags.model === undefined ? undefined : String(flags.model),
    spec: flags.spec === undefined ? undefined : String(flags.spec),
    configFile: flags.config === undefined ? undefined : String(flags.config),
    view: flags.view === undefined ? undefined : String(flags.view),
    iterations: numberFlag(flags, "iterations"),
    maxDepth: numberFlag(flags, "max-depth"),
    memoryMb: numberFlag(flags, "memory"),
    timeoutSeconds: numberFlag(flags, "timeout"),
    out: flags.out === undefined ? "statechart-output" : String(flags.out),
    keepTemp: flags["keep-temp"] === true,
    verbose: flags.verbose === true,
  };

  const needsCoyote = engine === "coyote" || engine === "both";
  const needsSpin = engine === "spin" || engine === "both";
  if (needsCoyote && command.project === undefined)
    throw new Error(`--engine ${engine} needs --project FILE, the .csproj of the Coyote test project.`);
  if (needsCoyote && command.project !== undefined) {
    if (!command.project.endsWith(".csproj"))
      throw new Error(`--project wants a .csproj file, not ${JSON.stringify(command.project)}.`);
    existingFile("project", command.project, ".csproj");
  }
  if (!needsCoyote && command.project !== undefined)
    throw new Error(`--project applies only to --engine coyote or both, not to ${engine}.`);
  if (!needsCoyote && command.test !== undefined)
    throw new Error(`--test applies only to --engine coyote or both, not to ${engine}.`);
  if (command.project === undefined && command.test !== undefined)
    throw new Error("--test selects a Coyote test method, so it needs --project FILE.");
  if (needsSpin && command.model === undefined)
    throw new Error(`--engine ${engine} needs --model FILE, the .pml model to verify.`);
  if (needsSpin && command.model !== undefined) {
    if (!command.model.endsWith(".pml"))
      throw new Error(`--model wants a .pml file, not ${JSON.stringify(command.model)}.`);
    existingFile("model", command.model, "Promela model");
  }
  if (!needsSpin && command.model !== undefined)
    throw new Error(`--model applies only to --engine spin or both, not to ${engine}.`);
  if (engine === "tla") {
    if (command.spec === undefined) throw new Error("--engine tla needs --spec FILE, the TLA+ spec.");
    if (!command.spec.endsWith(".tla"))
      throw new Error(`--spec wants a .tla file, not ${JSON.stringify(command.spec)}.`);
    existingFile("spec", command.spec, "TLA+ spec");
    if (command.configFile === undefined)
      command.configFile = command.spec.replace(/\.tla$/, ".cfg");
    if (!fs.existsSync(command.configFile))
      throw new Error(`Cannot find the TLC config ${command.configFile}. Pass --config FILE.`);
  } else if (command.spec !== undefined || command.configFile !== undefined)
    throw new Error(`--spec and --config apply only to --engine tla, not to ${engine}.`);
  if (engine !== "coyote" && engine !== "both" && command.iterations !== undefined)
    throw new Error("--iterations is a Coyote search budget; it needs --engine coyote or both.");
  if (!needsSpin && (command.maxDepth !== undefined || command.memoryMb !== undefined))
    throw new Error("--max-depth and --memory are Spin budgets; they need --engine spin or both.");
  if (command.view !== undefined && engine !== "tla")
    throw new Error("--view applies only to --engine tla in verify.");
  return command;
};

export const parseReplay = (args: string[]): ReplayCommand => {
  const parsed = parseCommon(args);
  const flags = parsed.values as Record<string, unknown>;
  if (parsed.positionals.length)
    throw new Error(`statechart replay takes no positional arguments: ${parsed.positionals.join(" ")}.`);
  const engine = flags.engine;
  if (engine !== "coyote" && engine !== "spin")
    throw new Error(`--engine wants coyote or spin${engine === undefined ? "" : `, not ${JSON.stringify(engine)}`}.`);
  const command: ReplayCommand = {
    sub: "replay",
    engine,
    project: flags.project === undefined ? undefined : String(flags.project),
    model: flags.model === undefined ? undefined : String(flags.model),
    test: flags.test === undefined ? undefined : String(flags.test),
    trace: flags.trace === undefined ? "" : String(flags.trace),
    out: flags.out === undefined ? "statechart-replay" : String(flags.out),
    timeoutSeconds: numberFlag(flags, "timeout"),
    keepTemp: flags["keep-temp"] === true,
    verbose: flags.verbose === true,
  };
  if (engine === "spin") {
    if (command.model === undefined)
      throw new Error("--engine spin needs --model FILE, the model the trail came from.");
    existingFile("model", command.model, "Promela model");
  } else {
    if (command.project === undefined)
      throw new Error("--engine coyote needs --project FILE, the test project the trace came from.");
    if (!command.project.endsWith(".csproj"))
      throw new Error(`--project wants a .csproj file, not ${JSON.stringify(command.project)}.`);
    existingFile("project", command.project, ".csproj");
  }
  if (command.trace === "")
    throw new Error(`statechart replay --engine ${engine} needs --trace FILE.`);
  if (!fs.existsSync(command.trace))
    throw new Error(`Cannot find the trace ${command.trace} from --trace.`);
  if (engine === "coyote" && command.model !== undefined)
    throw new Error("--model applies to --engine spin replays.");
  if (engine === "spin" && command.test !== undefined)
    throw new Error("--test applies to --engine coyote replays.");
  return command;
};

export const parseDoctor = (args: string[]): DoctorCommand => {
  const parsed = parseCommon(args);
  const flags = parsed.values as Record<string, unknown>;
  if (parsed.positionals.length)
    throw new Error(`statechart doctor takes no positional arguments: ${parsed.positionals.join(" ")}.`);
  for (const name of [
    "project",
    "test",
    "model",
    "spec",
    "config",
    "view",
    "iterations",
    "max-depth",
    "memory",
    "timeout",
    "out",
    "trace",
  ])
    if (flags[name] !== undefined)
      throw new Error(`--${name} does not apply to statechart doctor.`);
  const engine = flags.engine;
  if (engine !== undefined && engine !== "coyote" && engine !== "spin" && engine !== "tla" && engine !== "lean")
    throw new Error(`--engine wants coyote, spin, tla, or lean, not ${JSON.stringify(engine)}.`);
  return { sub: "doctor", engine };
};

/** Parse the first token and dispatch to the subcommand parser. */
export const parseSubcommand = (name: string, args: string[]): Command => {
  if (name === "verify") return parseVerify(args);
  if (name === "replay") return parseReplay(args);
  if (name === "doctor") return parseDoctor(args);
  throw new Error(`${JSON.stringify(name)} is not a statechart subcommand.`);
};

/** Where a verify run stages its scratch work. */
export const workDirParent = (): string => path.join(process.env.TEMP ?? process.env.TMP ?? ".");
