// The Coyote engine run: build the test project without editing it, rewrite a
// copy of the built assemblies, run the tester, and normalize the evidence.
//
// The target project is never modified: the build writes its outputs to a
// scratch artifacts directory, the rewriter works on a copy, and the
// reproduced schedule is preserved for `statechart replay`.

import fs from "node:fs";
import path from "node:path";
import { type ChildResult, type EngineRun, type RunInput, ToolError } from "../contract.ts";
import type { EngineEvidence, PropertyEvidence } from "../../evidence/types.ts";
import { coyoteChildEnv, discoverCoyote } from "./discover.ts";

type CoyoteArgs = {
  project?: string;
  test?: string;
  iterations?: number;
  timeoutSeconds?: number;
  verbose?: boolean;
  /** Replay mode: the trace file to reproduce instead of a search. */
  trace?: string;
};

const argsOf = (input: RunInput): CoyoteArgs => {
  const args = input.args as CoyoteArgs;
  if (args.project === undefined) throw new Error("The Coyote adapter needs a project.");
  return args;
};

const writeArtifact = (dir: string, name: string, text: string): string => {
  fs.writeFileSync(path.join(dir, name), text.endsWith("\n") ? text : `${text}\n`);
  return name;
};

/** Copy a build output tree, preserving native-asset and localization folders. */
const copyTree = (source: string, destination: string, skip?: (name: string) => boolean): void => {
  fs.mkdirSync(destination, { recursive: true });
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    if (skip?.(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) copyTree(from, to);
    else fs.copyFileSync(from, to);
  }
};

const TEST_METHODS = /Found '(\d+)' test methods declared[^.]*\./;
const METHOD_LIST = /^\s{2}(\S+)$/gm;

/** The test method names coyote lists when it needs --method. */
export const parseCandidateMethods = (text: string): string[] => {
  if (!TEST_METHODS.test(text)) return [];
  return [...text.matchAll(METHOD_LIST)].map((match) => match[1]);
};

/** The seed coyote printed for the strategy it chose. */
export const parseSeed = (text: string): string | undefined =>
  /seed:(\d+)/.exec(text)?.[1];

/** The test method coyote selected. */
export const parseTestMethod = (text: string): string | undefined =>
  /Setting up the '([^']+)' test/.exec(text)?.[1];

/** The bug message from the failing exception, when one fired. */
export const parseBug = (text: string): { message: string; file?: string; line?: number } | undefined => {
  const match = /\[coyote::error\] (?:Unhandled exception\. )?(.+)/.exec(text);
  if (!match) return undefined;
  const message = match[1].split(/\r?\n/)[0];
  const place = /in (.+?):line (\d+)/.exec(match[1]);
  return {
    message,
    file: place?.[1],
    line: place ? Number(place[2]) : undefined,
  };
};

const explorationNumber = (text: string, label: string): number | undefined => {
  const match = new RegExp(`${label}: (\\d+) \\(min\\), (\\d+) \\(avg\\), (\\d+) \\(max\\)`).exec(text);
  return match ? Number(match[2]) : undefined;
};

/** The assembly DLL names a csproj builds and references as projects. */
export const projectAssemblies = (csproj: string): string[] => {
  const text = fs.readFileSync(csproj, "utf8");
  const name = path.basename(csproj, ".csproj");
  const assemblies = new Set<string>([name]);
  for (const match of text.matchAll(/<ProjectReference\s+Include="([^"]+)"/g)) {
    const referenced = match[1].replace(/\\/g, "/");
    assemblies.add(path.basename(referenced, ".csproj"));
  }
  return [...assemblies];
};

/** Build the project with outputs kept out of the project's own folder. */
const buildProject = async (
  input: RunInput,
  dotnet: string,
  project: string,
  artifacts: string,
): Promise<string> => {
  input.log(`coyote: building ${path.basename(project)} with the .NET SDK`);
  // Node reuse and the shared compiler outlive the build; both are disabled so
  // no dotnet process keeps a handle inside the scratch directory.
  const buildFlags = ["build", project, "--artifacts-path", artifacts, "-nr:false", "/p:UseSharedCompilation=false"];
  const build = await input.run(dotnet, buildFlags, {
    env: coyoteChildEnv(process.env),
  });
  if (build.error || build.status !== 0) {
    const fallback = await input.run(
      dotnet,
      ["build", project, "-nr:false", "/p:UseSharedCompilation=false"],
      { env: coyoteChildEnv(process.env) },
    );
    if (fallback.error || fallback.status !== 0) {
      throw new ToolError(
        "coyote",
        `dotnet build failed for ${project}:\n${(build.stderr || build.stdout).trim().split(/\r?\n/).slice(0, 12).join("\n")}`,
      );
    }
    input.log(
      "coyote: this SDK has no --artifacts-path, so MSBuild wrote its bin and obj folders into the project directory.",
    );
    return `${path.dirname(path.resolve(project))}${path.sep}bin`;
  }
  return path.join(artifacts, "bin");
};

/** Find the built test assembly under the artifacts bin directory. */
const findTestAssembly = (binDir: string, projectName: string): string => {
  const candidates: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === `${projectName}.dll`) candidates.push(full);
    }
  };
  walk(binDir);
  if (candidates.length !== 1)
    throw new ToolError(
      "coyote",
      `The build produced ${candidates.length} ${projectName}.dll copies under ${binDir}; expected exactly one.`,
    );
  return candidates[0];
};

export const runCoyote = async (input: RunInput): Promise<EngineRun> => {
  const args = argsOf(input);
  const discovery = await discoverCoyote({ probe: input.run });
  if (!discovery.ready || !discovery.toolchain) {
    return {
      evidence: {
        engine: "coyote",
        status: "tool-error",
        assumptions: [],
        limitations: ["Coyote did not run, so no implementation behavior was tested."],
        properties: [],
        diagnostics: discovery.missing.map((message) => ({ severity: "error" as const, message })),
      },
      provenance: discovery.provenance,
      artifacts: [],
    };
  }
  const toolchain = discovery.toolchain;
  const projectFile = path.resolve(args.project);
  const projectName = path.basename(projectFile, ".csproj");
  const work = input.workDir;
  const artifacts = path.join(work, "artifacts");
  fs.mkdirSync(work, { recursive: true });

  const binDir = await buildProject(input, toolchain.dotnet, projectFile, artifacts);
  const testDll = findTestAssembly(binDir, projectName);

  // Work on a copy so the rewriter never touches the build output either.
  const runDir = path.join(work, "run");
  copyTree(path.dirname(testDll), runDir, (name) => name === "rewritten");

  const assemblies = projectAssemblies(projectFile)
    .map((name) => `${name}.dll`)
    .filter((name) => fs.existsSync(path.join(runDir, name)));
  const rewriteConfig = {
    AssembliesPath: runDir,
    OutputPath: path.join(runDir, "rewritten"),
    Assemblies: assemblies,
  };
  const rewriteFile = path.join(work, "rewrite.coyote.json");
  fs.writeFileSync(rewriteFile, `${JSON.stringify(rewriteConfig, null, 2)}\n`);

  input.log(`coyote: rewriting ${assemblies.join(", ")} in the scratch copy`);
  const rewrite = await input.run(toolchain.coyote, ["rewrite", rewriteFile], {
    cwd: work,
    env: coyoteChildEnv(process.env),
  });
  if (rewrite.error || rewrite.status !== 0) {
    throw new ToolError(
      "coyote",
      `coyote rewrite failed: ${rewrite.stderr.trim() || rewrite.stdout.trim() || `exit ${rewrite.status}`}`,
    );
  }

  // The rewriter emits only the assemblies it rewrote. Put the remaining
  // dependencies (native assets, runtime configuration, third-party DLLs)
  // beside them so the tester can resolve them from its working directory.
  const rewrittenDir = path.join(runDir, "rewritten");
  copyTree(runDir, rewrittenDir, (name) => name === "rewritten" || assemblies.includes(name));

  const rewrittenDll = path.join(runDir, "rewritten", `${projectName}.dll`);
  const reports = path.join(work, "reports");
  const testArgs = [
    "test",
    rewrittenDll,
    "--iterations",
    String(args.iterations ?? 100),
    "-o",
    reports,
    "--console",
  ];
  if (args.test !== undefined) testArgs.push("-m", args.test);
  if (args.timeoutSeconds !== undefined) testArgs.push("--timeout", String(args.timeoutSeconds));

  const isReplay = args.trace !== undefined;
  let command = "test";
  let commandArgs = testArgs;
  if (isReplay) {
    // The replayer expects a *.trace file, so the preserved schedule is
    // restored under that name in the scratch directory.
    const replayTrace = path.join(work, "replay.trace");
    fs.copyFileSync(path.resolve(args.trace!), replayTrace);
    command = "replay";
    commandArgs = ["replay", rewrittenDll, replayTrace];
    if (args.test !== undefined) commandArgs.push("-m", args.test);
  }

  input.log(
    `coyote: ${command} ${projectName}${args.test === undefined ? "" : ` method ${args.test}`}`,
  );
  const result = await input.run(toolchain.coyote, commandArgs, {
    cwd: path.dirname(rewrittenDll),
    env: coyoteChildEnv(process.env),
    outputFile: path.join(input.artifactDir, "engine-report.txt"),
  });
  const output = `${result.stdout}${result.stderr}`;
  const artifactsWritten: string[] = ["engine-report.txt"];

  // The method list means the invocation must name one test method.
  const candidates = parseCandidateMethods(output);
  if (candidates.length) {
    return {
      evidence: {
        engine: "coyote",
        status: "configuration-error",
        assumptions: [],
        limitations: ["Coyote did not run, so no implementation behavior was tested."],
        properties: [],
        diagnostics: [
          {
            severity: "error" as const,
            message: `The assembly declares ${candidates.length} Coyote [Test] methods, so --test must name one: ${candidates.join(", ")}.`,
          },
        ],
      },
      provenance: discovery.provenance,
      artifacts: artifactsWritten,
    };
  }

  if (result.error) {
    throw new ToolError("coyote", `coyote ${command} could not run: ${result.error.message}.`);
  }

  const seed = parseSeed(output);
  const method = parseTestMethod(output) ?? args.test;
  const bug = parseBug(output);
  // coyote test says "Found N bug"; coyote replay says "Reproduced N bug".
  const bugs = /(?:Found|Reproduced) (\d+) bug/.exec(output);
  const found = bugs ? Number(bugs[1]) : 0;

  const statistics: Record<string, number> = {
    iterations: args.iterations ?? 100,
    bugsFound: found,
  };
  const paths = /Explored (\d+) execution paths/.exec(output);
  if (paths) statistics.executionPaths = Number(paths[1]);
  const decisions = explorationNumber(output, "Number of scheduling decisions in fair terminating execution paths");
  if (decisions !== undefined) statistics.schedulingDecisions = decisions;
  const operations = explorationNumber(output, "Controlled");
  if (operations !== undefined) statistics.controlledOperations = operations;

  const uncontrolled = /uncontrolled|not rewritten/i.test(output) && found > 0 && bug !== undefined && /uncontrolled|rewritten/i.test(bug.message);

  const properties: PropertyEvidence[] = [
    {
      id: `coyote-test:${method ?? projectName}`,
      description: isReplay
        ? `Replay of the preserved schedule in ${method ?? "the test"}: the run reproduces the reported violation when the code still has the bug.`
        : `${method ?? "The Coyote test"} finds no bug within ${args.iterations ?? 100} controlled iterations.`,
      status:
        found > 0
          ? uncontrolled
            ? "inconclusive"
            : "violated"
          : result.status === 0
            ? "passed"
            : "inconclusive",
    },
  ];

  const status: EngineEvidence["status"] = isReplay
    ? found > 0
      ? "counterexample-found"
      : result.status === 0
        ? "verified"
        : "inconclusive"
    : found > 0
      ? uncontrolled
        ? "inconclusive"
        : "counterexample-found"
      : result.status === 2 || result.status === 3
        ? "tool-error"
        : result.status === 0
          ? "verified"
          : "tool-error";

  const diagnostics: EngineEvidence["diagnostics"] = [];
  if (uncontrolled)
    diagnostics.push({
      severity: "warning" as const,
      message:
        "Coyote reported uncontrolled concurrency, so it could not steer every interleaving. Rewrite the assembly that performs the uncontrolled call, or mock that dependency, before trusting this run.",
    });

  const evidence: EngineEvidence = {
    engine: "coyote",
    engineVersion: toolchain.coyoteVersion,
    status,
    assumptions: isReplay
      ? [
          "The replay follows the preserved schedule step by step, so it exercises exactly one interleaving.",
        ]
      : [
          "Coyote systematically explores scheduling decisions of the rewritten assemblies under its controlled runtime; it does not enumerate every CLR interleaving.",
          `The search budget is ${args.iterations ?? 100} iterations per run; a clean run means no bug was found within that budget.`,
          "The database and cache are controlled test doubles with Task.Yield seams, so the run tests the code's use of those seams, not any real store's isolation semantics.",
          "Unrewritten dependencies execute atomically under partially-controlled exploration, so their internal interleavings are not explored.",
        ],
    limitations: [
      "The verdict covers only the code the test method exercises within its budget.",
      "Coyote explores sequentially consistent schedules; memory-ordering effects are out of scope.",
      "Binary rewriting changes the compiled IL of the scratch copy, not its source, and not the target project's files.",
    ],
    properties,
    statistics,
    diagnostics,
  };

  const reproduction: Record<string, unknown> = {
    engine: "coyote",
    method,
    seed,
    iterations: args.iterations ?? 100,
    assembly: `${projectName}.dll`,
  };
  if (isReplay) reproduction.replayedTrace = path.resolve(args.trace!);
  const coyoteOutput = firstReportDir(reports);
  if (coyoteOutput) {
    for (const entry of fs.readdirSync(coyoteOutput)) {
      if (entry.endsWith(".trace")) {
        fs.copyFileSync(path.join(coyoteOutput, entry), path.join(input.artifactDir, "trace.json"));
        artifactsWritten.push("trace.json");
        reproduction.traceFile = "coyote/trace.json";
        reproduction.replayCommand = `statechart replay --engine coyote --project ${args.project} --trace <out>/coyote/trace.json${args.test === undefined ? "" : ` --test ${args.test}`}`;
      }
    }
  }
  artifactsWritten.push(
    writeArtifact(input.artifactDir, "reproduction-info.json", JSON.stringify(reproduction, null, 2)),
  );

  if (bug && found > 0) {
    evidence.traces = [
      {
        id: "coyote-schedule-1",
        propertyId: `coyote-test:${method ?? projectName}`,
        description: `Coyote's bug report: ${bug.message}`,
        events: [
          {
            sequence: 0,
            actor: method ?? projectName,
            action: "assertion failed",
            from: { message: bug.message },
            sourceLocation: { file: bug.file, line: bug.line },
          },
        ],
      },
    ];
  }

  return {
    evidence,
    provenance: {
      executable: toolchain.coyote,
      version: toolchain.coyoteVersion,
      source: `coyote ${toolchain.coyoteVersion} on .NET SDK ${toolchain.dotnetSdks[0] ?? "?"}`,
    },
    artifacts: artifactsWritten,
  };
};

/** Coyote writes its reports under <outdir>/CoyoteOutput when it has any. */
const firstReportDir = (reports: string): string | undefined => {
  const coyote = path.join(reports, "CoyoteOutput");
  if (fs.existsSync(coyote)) return coyote;
  return fs.existsSync(reports) ? reports : undefined;
};
