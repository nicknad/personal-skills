// The Spin engine run: validate, generate, compile, verify, replay, normalize.
//
// The verifier that Spin generates (pan) always exits 0 after a finished
// search, so every verdict below is read from pan's printed output. A search
// that stopped at a budget is never reported as verified.

import fs from "node:fs";
import path from "node:path";
import { type EngineRun, type RunInput, ToolError } from "../contract.ts";
import type { EngineEvidence, PropertyEvidence } from "../../evidence/types.ts";
import { discoverSpin } from "./discover.ts";
import { parseClaims, parsePanOutput, parseTrailReplay, parseReplayViolation, type PassResult } from "./parse.ts";

type SpinArgs = {
  model?: string;
  maxDepth?: number;
  memoryMb?: number;
  verbose?: boolean;
};

const exeName = (base: string): string => (process.platform === "win32" ? `${base}.exe` : base);

/** The first directory on PATH that holds the named executable, when any. */
const dirOfExecutable = (name: string): string | undefined => {
  if (name.includes(path.sep) || name.includes("/")) return path.dirname(name);
  const dirs = (process.env.PATH ?? "").split(path.delimiter).filter(Boolean);
  const exts = process.platform === "win32" ? [".exe", ".cmd", ".bat", ""] : [""];
  for (const dir of dirs)
    for (const ext of exts)
      if (fs.existsSync(path.join(dir, `${name}${ext}`))) return dir;
  return undefined;
};

const argsOf = (input: RunInput): SpinArgs => {
  const args = input.args as SpinArgs;
  if (args.model === undefined) throw new Error("The Spin adapter needs a model.");
  return args;
};

const writeArtifact = (dir: string, name: string, text: string): string => {
  fs.writeFileSync(path.join(dir, name), text.endsWith("\n") ? text : `${text}\n`);
  return name;
};

const banner = (text: string): string => `${text}\n`;

type Pass = { title: string; text: string; result: PassResult; binary: string; claim?: string };

export const runSpin = async (input: RunInput): Promise<EngineRun> => {
  const args = argsOf(input);
  const discovery = await discoverSpin({ probe: input.run });
  if (!discovery.ready || !discovery.toolchain) {
    return {
      evidence: {
        engine: "spin",
        status: "tool-error",
        assumptions: [],
        limitations: ["Spin did not run, so nothing about the model was checked."],
        properties: [],
        diagnostics: discovery.missing.map((message) => ({ severity: "error" as const, message })),
      },
      provenance: discovery.provenance,
      artifacts: [],
    };
  }
  const toolchain = discovery.toolchain;
  const modelFile = path.resolve(args.model);
  const modelText = fs.readFileSync(modelFile, "utf8");
  const modelName = path.basename(modelFile);
  fs.copyFileSync(modelFile, path.join(input.artifactDir, modelName));
  const artifacts = [modelName];

  const logParts: string[] = [];

  // Spin preprocesses the model with the C compiler's preprocessor, so the
  // compiler must be reachable from the environment spin inherits. Windows
  // spells the search path Path, so reuse whatever key the platform uses
  // instead of shadowing it with a second, differently-cased key.
  const ccDir = dirOfExecutable(toolchain.cc);
  const env: NodeJS.ProcessEnv = { ...process.env };
  if (ccDir) {
    const pathKey =
      Object.keys(env).find((key) => key.toLowerCase() === "path") ?? "PATH";
    const previous = env[pathKey];
    if (typeof previous !== "string" || !previous.split(path.delimiter).includes(ccDir))
      env[pathKey] = previous ? `${ccDir}${path.delimiter}${previous}` : ccDir;
  }

  const work = input.workDir;
  fs.mkdirSync(work, { recursive: true });
  // spin reads the model from its working directory and writes pan.[chmtb]
  // and the trail there, so the model is copied in rather than referenced.
  fs.copyFileSync(modelFile, path.join(work, modelName));

  input.log(`spin: generating the verifier for ${modelName}`);
  const generated = await input.run(toolchain.spin, ["-a", modelName], { cwd: work, env });
  if (generated.error || generated.status !== 0) {
    throw new ToolError(
      "spin",
      `spin -a could not generate a verifier for ${modelName}: ${generated.stderr.trim() || generated.error?.message || `exit ${generated.status}`}`,
    );
  }
  logParts.push(banner(`spin -a ${modelName}`), generated.stdout, generated.stderr);
  const claims = parseClaims(generated.stdout);

  const panSource = path.join(work, "pan.c");
  if (!fs.existsSync(panSource))
    throw new ToolError("spin", `spin -a produced no pan.c for ${modelName}.`);

  const memoryDefine = args.memoryMb !== undefined ? [`-DMEMLIM=${args.memoryMb}`] : [];
  const depthFlag = args.maxDepth !== undefined ? [`-m${args.maxDepth}`] : [];

  const safetyBinary = path.join(work, exeName("pan-safety"));
  input.log("spin: compiling the safety verifier");
  const safetyBuild = await input.run(
    toolchain.cc,
    ["-o", safetyBinary, ...memoryDefine, "-DNOCLAIM", "pan.c"],
    { cwd: work },
  );
  if (safetyBuild.error || safetyBuild.status !== 0) {
    throw new ToolError(
      "spin",
      `The C compiler could not build the verifier: ${safetyBuild.stderr.trim() || safetyBuild.error?.message || `exit ${safetyBuild.status}`}`,
    );
  }
  logParts.push(banner("compile safety verifier"), safetyBuild.stdout, safetyBuild.stderr);

  const passes: Pass[] = [];
  const panPass = async (binary: string, flags: string[], title: string, claim?: string) => {
    input.log(`spin: ${title}`);
    const run = await input.run(binary, flags, { cwd: work, env });
    const text = `${banner(title)}${run.stdout}${run.stderr}`;
    if (run.error) throw new ToolError("spin", `The verifier could not run (${title}): ${run.error.message}.`);
    passes.push({ title, text, result: parsePanOutput(text), binary, claim });
  };

  await panPass(safetyBinary, depthFlag, "safety: assertions and end states");

  const acceptanceBinary = path.join(work, exeName("pan-claims"));
  if (claims.length) {
    input.log("spin: compiling the acceptance verifier for the ltl claims");
    const build = await input.run(toolchain.cc, ["-o", acceptanceBinary, ...memoryDefine, "pan.c"], {
      cwd: work,
    });
    if (build.error || build.status !== 0) {
      throw new ToolError(
        "spin",
        `The C compiler could not build the acceptance verifier: ${build.stderr.trim() || build.error?.message || `exit ${build.status}`}`,
      );
    }
    logParts.push(banner("compile acceptance verifier"), build.stdout, build.stderr);
    for (const claim of claims)
      await panPass(acceptanceBinary, ["-a", "-N", claim, ...depthFlag], `acceptance: ltl ${claim}`, claim);
  }

  const verifierText = logParts.join("");
  const passText = passes.map((pass) => pass.text).join("\n");
  artifacts.push(writeArtifact(input.artifactDir, "verifier-output.txt", `${verifierText}${passText}`));

  const anyViolation = passes.some((pass) => pass.result.violations.length > 0);
  const depthExceeded = passes.some((pass) => pass.result.depthExceeded);
  const outOfMemory = passes.some((pass) => pass.result.outOfMemory);
  const truncatedWithoutViolation =
    passes.some((pass) => pass.result.truncated) && !anyViolation;
  const inconclusive = depthExceeded || outOfMemory || truncatedWithoutViolation;

  const safety = passes[0].result;
  const properties: PropertyEvidence[] = [];
  properties.push({
    id: "spin-assertions",
    description: "No assertion of the model fails on any explored interleaving.",
    status: safety.violations.some((v) => v.kind === "assertion")
      ? "violated"
      : inconclusive
        ? "inconclusive"
        : "passed",
  });
  properties.push({
    id: "spin-invalid-end-states",
    description:
      "Every explored execution ends in a valid end state, so no process is stuck waiting forever.",
    status: safety.violations.some((v) => v.kind === "invalid-end-state")
      ? "violated"
      : inconclusive
        ? "inconclusive"
        : "passed",
  });
  for (const pass of passes) {
    if (pass.claim === undefined) continue;
    properties.push({
      id: `spin-ltl-${pass.claim}`,
      description: `The ltl property ${pass.claim} holds on every explored behavior.`,
      status: pass.result.violations.some((v) => v.kind === "acceptance-cycle")
        ? "violated"
        : inconclusive
          ? "inconclusive"
          : "passed",
    });
  }

  const statistics: Record<string, number> = {};
  for (const pass of passes) {
    if (pass.result.statesStored !== undefined)
      statistics.statesStored = Math.max(statistics.statesStored ?? 0, pass.result.statesStored);
    if (pass.result.transitions !== undefined)
      statistics.transitions = Math.max(statistics.transitions ?? 0, pass.result.transitions);
    if (pass.result.depthReached !== undefined)
      statistics.depthReached = Math.max(statistics.depthReached ?? 0, pass.result.depthReached);
    if (pass.result.elapsed !== undefined) statistics.elapsedSeconds = pass.result.elapsed;
  }

  const diagnostics: EngineEvidence["diagnostics"] = [];
  if (depthExceeded && !anyViolation)
    diagnostics.push({
      severity: "warning",
      message: `The search stopped at the depth budget${args.maxDepth === undefined ? "" : ` of ${args.maxDepth} steps`}, so not every interleaving was explored. Raise --max-depth or shrink the model.`,
    });
  if (outOfMemory && !anyViolation)
    diagnostics.push({
      severity: "warning",
      message: `The verifier ran out of memory${args.memoryMb === undefined ? "" : ` at its ${args.memoryMb} MB budget`}, so the search is incomplete.`,
    });

  const assumptions = [
    "The Promela model is a finite abstraction of the protocol, written by hand; Spin explores every interleaving of the modeled processes, not of the real implementation.",
    "pan's partial order reduction is enabled: it preserves the checked properties while exploring fewer intermediate orderings.",
    "Cache and database behavior is modeled by the model's own variables, so a clean verdict proves the abstraction's rules, not any real store's isolation semantics.",
    "printf events are disabled during verification; counterexample events come from deterministically replaying the preserved trail.",
  ];
  const limitations: string[] = [];
  if (args.maxDepth !== undefined) limitations.push(`The search is bounded to ${args.maxDepth} steps per pass.`);
  if (args.memoryMb !== undefined) limitations.push(`The verifier is bounded to ${args.memoryMb} MB of memory.`);
  if (!claims.length)
    limitations.push("The model declares no ltl properties, so no liveness behavior was checked.");
  limitations.push("The verdict covers the model as written; it says nothing about code the model omits.");

  const status: EngineEvidence["status"] = anyViolation
    ? "counterexample-found"
    : inconclusive
      ? "inconclusive"
      : "verified";

  const evidence: EngineEvidence = {
    engine: "spin",
    engineVersion: toolchain.spinVersion,
    status,
    assumptions,
    limitations,
    properties,
    statistics,
    diagnostics,
  };

  if (anyViolation) {
    const failing = passes.filter((pass) => pass.result.violations.length > 0).at(-1)!;
    const trailName = `${modelName}.trail`;
    const trailPath = path.join(work, trailName);
    if (fs.existsSync(trailPath)) {
      fs.copyFileSync(trailPath, path.join(input.artifactDir, "counterexample.trail"));
      artifacts.push("counterexample.trail");
      input.log("spin: replaying the counterexample trail");
      const replayFlags = failing.claim === undefined ? ["-r", trailName, "-S"] : ["-r", trailName, "-S", "-N", failing.claim];
      const replay = await input.run(failing.binary, replayFlags, { cwd: work, env });
      const replayText = `${replay.stdout}${replay.stderr}`;
      writeArtifact(input.artifactDir, "counterexample.txt", replayText);
      artifacts.push("counterexample.txt");
      const events = parseTrailReplay(replayText);
      const replayViolation = parseReplayViolation(replayText);
      if (events.length) {
        evidence.traces = [
          {
            id: "spin-trail-1",
            propertyId:
              replayViolation?.kind === "acceptance-cycle"
                ? `spin-ltl-${failing.claim ?? "claim"}`
                : replayViolation?.kind === "invalid-end-state"
                  ? "spin-invalid-end-states"
                  : "spin-assertions",
            description: replayViolation
              ? `Spin's counterexample: ${replayViolation.message} at depth ${replayViolation.depth ?? "?"}.`
              : "Spin's counterexample trail.",
            events: events.map((event) => ({
              sequence: event.sequence,
              actor: event.actor,
              action: event.action,
              resource: modelName,
              from: event.values,
            })),
          },
        ];
      } else {
        diagnostics.push({
          severity: "warning",
          message:
            "The replayed trail printed no @SC_EVENT lines, so the counterexample shows only pan's own steps. Add printf(\"@SC_EVENT|actor|action|key=value\\n\") markers to the model to name the steps.",
        });
      }
    }
  }

  return {
    evidence,
    provenance: {
      executable: toolchain.spin,
      version: toolchain.spinVersion,
      source: `spin ${toolchain.spinVersion} with ${toolchain.cc} ${toolchain.ccVersion}`,
    },
    artifacts,
  };
};
