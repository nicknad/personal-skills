// The TLA+ engine adapter: the existing TLC workflow wrapped in the adapter
// contract, so a verify run can combine TLC results with Coyote and Spin.
//
// The legacy positional command keeps its own output layout and exit codes.
// This adapter runs the same check() and compile(), keeps their raw files,
// and adds the normalized evidence the shared presentation reads.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inspect } from "node:util";
import type { EngineRun, RunInput } from "../contract.ts";
import type { EngineEvidence, PropertyEvidence, TraceEvent } from "../../evidence/types.ts";
import type { Bug, CheckResult, Rule, Vars } from "../../ir.ts";
import { defaultState, type View } from "../../ir.ts";
import { compile } from "../../pipeline.ts";
import { check } from "../../run.ts";
import { checkView } from "../../frontends/view.ts";

type TlaArgs = {
  spec?: string;
  configFile?: string;
  view?: string;
  verbose?: boolean;
};

const argsOf = (input: RunInput): TlaArgs => {
  const args = input.args as TlaArgs;
  if (args.spec === undefined || args.configFile === undefined)
    throw new Error("The TLA+ adapter needs a spec and a config.");
  return args;
};

const describeRule = (rule: Rule): string =>
  rule.kind === "deadlock"
    ? "No reachable state of the model is deadlocked."
    : rule.kind === "invariant"
      ? `The invariant ${rule.name} holds in every reachable state.`
      : `The temporal property ${rule.name} holds on every behavior.`;

/** Evidence for the states and steps of a graph, when it fits the budget. */
const graphEvidence = (result: CheckResult): Pick<EngineEvidence, "states" | "transitions"> => {
  if (result.graph.states.size > 500 || result.graph.steps.length > 2000) return {};
  const states = [...result.graph.states.entries()].map(([id, state]) => ({
    id,
    label: defaultState(state.vars as Vars),
    variables: Object.fromEntries(
      Object.entries(state.vars as Vars).map(([name, value]) => [name, String(value)]),
    ),
  }));
  const transitions = result.graph.steps.map((step, index) => ({
    id: `t${index}`,
    from: step.from,
    to: step.to,
    action: step.action,
  }));
  return { states, transitions };
};

const bugEvents = (result: CheckResult, bug: Bug): TraceEvent[] => {
  const events: TraceEvent[] = [
    {
      sequence: 0,
      actor: "tla",
      action: `start: ${defaultState(result.graph.states.get(bug.start)?.vars as Vars)}`,
    },
  ];
  bug.path.forEach((step, index) => {
    events.push({
      sequence: index + 1,
      actor: "tla",
      action: step.action,
      from: { state: step.from },
      to: { state: step.state },
    });
  });
  return events;
};

export const runTla = async (input: RunInput): Promise<EngineRun> => {
  const args = argsOf(input);
  const view: View = args.view
    ? checkView(
        await import(pathToFileURL(path.resolve(args.view)).href),
        inspect,
      )
    : checkView({}, inspect);

  const result = await check(path.resolve(args.spec), path.resolve(args.configFile));
  const compiled = compile(result, view);

  const artifacts: string[] = [];
  const write = (name: string, parts: Iterable<string | Uint8Array>) => {
    const chunks: (string | Uint8Array)[] = [...parts];
    const file = path.join(input.artifactDir, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const fd = fs.openSync(file, "w");
    try {
      for (const part of chunks) fs.writeSync(fd, typeof part === "string" ? Buffer.from(part) : part);
    } finally {
      fs.closeSync(fd);
    }
    artifacts.push(name);
  };

  // chart.mmd belongs to the shared charts/ folder; the orchestrator moves it.
  if (compiled.files.has("chart.mmd")) {
    write(path.join("..", "charts", "chart.mmd"), compiled.files.get("chart.mmd")!);
  }
  write("report.md", compiled.files.get("report.md")!);
  write("engine-report.txt", compiled.files.get("tlc.out")!);
  for (const [name, parts] of compiled.files)
    if (name.startsWith("tlc-") && name.endsWith(".out")) write(name, parts);

  const properties: PropertyEvidence[] = [];
  const verdictOf = (outcome: string): PropertyEvidence["status"] =>
    outcome === "broken" ? "violated" : outcome === "holds" ? "passed" : "not-checked";
  for (const verdict of result.rules)
    properties.push({
      id: `tla-${verdict.rule.kind}-${verdict.rule.name}`,
      description: describeRule(verdict.rule),
      status: verdictOf(verdict.outcome),
    });
  for (const property of result.properties)
    properties.push({
      id: `tla-property-${property.rule.name}`,
      description: describeRule(property.rule),
      status: verdictOf(property.outcome),
    });

  const notChecked = properties.some((p) => p.status === "not-checked");
  const violated = properties.some((p) => p.status === "violated");

  const status: EngineEvidence["status"] = violated
    ? "counterexample-found"
    : notChecked || result.states.cut
      ? "inconclusive"
      : result.exit === 0
        ? "verified"
        : "counterexample-found";

  const diagnostics: EngineEvidence["diagnostics"] = [];
  if (notChecked)
    diagnostics.push({
      severity: "warning",
      message:
        "TLC stopped before it could check every rule, so the unchecked rules may hold or break. Remove the rules that break, or make the model smaller, to check them.",
    });

  const evidence: EngineEvidence = {
    engine: "tla",
    status,
    assumptions: [
      "The spec is a finite model of the system, written by hand; TLC checks every reachable state of that model, not the real implementation.",
      "TLC runs with one worker and the pinned flags -workers 1 -fp 0 -lncheck final on the config as written.",
      result.states.complete
        ? "TLC explored the full state space within its bounds."
        : "TLC bounded its exploration; the unchecked rules are listed as such.",
    ],
    limitations: [
      "The verdict covers the model as written; abstraction gaps are the model author's to declare.",
    ],
    properties,
    statistics: {
      distinctStates: result.states.distinct,
      initialStates: result.states.initial,
    },
    diagnostics,
    ...graphEvidence(result),
  };

  if (violated) {
    const traces = (result.paths ?? []).map((bug, index) => ({
      id: `tla-trace-${index + 1}`,
      propertyId: `tla-${bug.rule.kind}-${bug.rule.name}`,
      description: `TLC's shortest path that breaks ${bug.rule.name}.`,
      events: bugEvents(result, bug),
    }));
    for (const property of result.properties)
      if (property.outcome === "broken" && property.bug)
        traces.push({
          id: `tla-trace-${property.rule.name}`,
          propertyId: `tla-property-${property.rule.name}`,
          description: `TLC's lasso that breaks ${property.rule.name}.`,
          events: bugEvents(result, { rule: property.rule, ...property.bug }),
        });
    if (traces.length) evidence.traces = traces;
  }

  return {
    evidence,
    provenance: {
      source: "TLC through tla2tools, as the legacy command runs it",
    },
    artifacts,
  };
};
