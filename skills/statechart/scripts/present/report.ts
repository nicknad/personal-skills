// The combined report, rendered from normalized evidence only.
//
// Each engine is presented on its own before the combined verdict, so a reader
// always sees what the implementation test and the abstract model each said.
// The report never merges two engines' properties into one claim.

import type { CombinedResult, EngineEvidence, EngineResult, PropertyEvidence } from "../evidence/types.ts";

const VERDICT_TEXT: Record<string, string> = {
  "verified": "verified",
  "counterexample-found": "counterexample found",
  "inconclusive": "inconclusive",
  "tool-error": "tool error",
  "configuration-error": "configuration error",
};

const ENGINE_NAME: Record<string, string> = {
  coyote: "Coyote (implementation testing)",
  spin: "Spin (protocol model checking)",
  tla: "TLA+ / TLC (compatibility engine)",
  lean: "Lean 4 (proof audit)",
};

const STATUS_TEXT: Record<string, string> = {
  passed: "passed",
  violated: "violated",
  inconclusive: "inconclusive",
  "not-checked": "not checked",
};

const shortHash = (sha256: string): string => sha256.slice(0, 12);

const propertiesTable = (properties: PropertyEvidence[]): string => {
  if (!properties.length) return "_No property was reported for this engine._";
  const rows = properties.map(
    (property) => `| ${STATUS_TEXT[property.status]} | ${property.description} |`,
  );
  return ["| Verdict | Property |", "| --- | --- |", ...rows].join("\n");
};

const engineSection = (engine: EngineResult): string[] => {
  const evidence: EngineEvidence = engine.evidence;
  const out: string[] = [`## ${ENGINE_NAME[evidence.engine]}`, ""];
  out.push(`Verdict: **${VERDICT_TEXT[evidence.status]}**.`);
  if (engine.provenance.source) out.push(`Toolchain: ${engine.provenance.source}.`);
  out.push("");
  out.push(propertiesTable(evidence.properties));
  out.push("");
  if (evidence.statistics && Object.keys(evidence.statistics).length) {
    const stats = Object.entries(evidence.statistics)
      .map(([key, value]) => `${key} ${value}`)
      .join(", ");
    out.push(`Statistics: ${stats}.`);
    out.push("");
  }
  if (evidence.traces?.length) {
    out.push("### Counterexample");
    for (const trace of evidence.traces) {
      out.push("");
      out.push(`**${trace.id}** (${trace.description ?? trace.propertyId}):`);
      const steps = trace.events.map((event) => {
        const detail = Object.entries(event.from ?? {})
          .map(([key, value]) => `${key}=${String(value)}`)
          .join(", ");
        return `${event.sequence + 1}. ${event.actor}: ${event.action}${detail ? ` (${detail})` : ""}${
          event.sourceLocation?.file
            ? ` at ${event.sourceLocation.file}${event.sourceLocation.line === undefined ? "" : `:${event.sourceLocation.line}`}`
            : ""
        }`;
      });
      out.push(...(steps.length ? steps.map((line) => `- ${line}`) : ["- The engine reported the violation without an event list."]));
    }
    out.push("");
  }
  if (evidence.assumptions.length) {
    out.push("Assumptions:");
    for (const assumption of evidence.assumptions) out.push(`- ${assumption}`);
    out.push("");
  }
  if (evidence.limitations.length) {
    out.push("Limitations:");
    for (const limitation of evidence.limitations) out.push(`- ${limitation}`);
    out.push("");
  }
  for (const diagnostic of evidence.diagnostics)
    out.push(`> ${diagnostic.severity === "error" ? "Error" : diagnostic.severity === "warning" ? "Warning" : "Note"}: ${diagnostic.message}`);
  if (evidence.diagnostics.length) out.push("");
  if (engine.artifacts.length) {
    out.push(`Raw artifacts: ${engine.artifacts.map((artifact) => `${evidence.engine}/${artifact}`).join(", ")}.`);
    out.push("");
  }
  return out;
};

/** The combined report.md a verify run publishes. */
export const reportLines = (result: CombinedResult, replay: boolean): string[] => {
  const { manifest } = result;
  const out: string[] = [
    replay ? "# Replay report" : "# Verification report",
    "",
    `Overall verdict: **${VERDICT_TEXT[result.overall]}**.`,
    "",
    `Run ${manifest.runId}, ${manifest.completedAt ?? manifest.startedAt}.`,
    "",
    "## What ran",
    "",
  ];
  if (manifest.inputs.length) {
    out.push("| Input | Kind | sha256 (first 12) |", "| --- | --- | --- |");
    for (const input of manifest.inputs)
      out.push(`| ${input.path} | ${input.kind} | ${shortHash(input.sha256)} |`);
    out.push("");
  }
  out.push(`Engines: ${manifest.engines.map((engine) => ENGINE_NAME[engine]).join(" and ")}.`);
  out.push("");

  for (const engine of result.engines) out.push(...engineSection(engine));

  out.push("## Combined verdict", "");
  if (result.comparisons?.length) {
    for (const comparison of result.comparisons) {
      out.push(`- ${comparison.description}`);
      if (comparison.note) out.push(`  - ${comparison.note}`);
    }
    out.push("");
  }
  switch (result.overall) {
    case "verified":
      out.push(
        "Every selected check completed within its budget without finding a violation. A Coyote pass is systematic testing within its iteration budget, not an exhaustive proof; a Spin pass proves the finite model as written; a TLC pass checks the spec's reachable states.",
      );
      break;
    case "counterexample-found":
      out.push(
        "At least one engine found a concrete failing execution. Read that engine's counterexample above, replay it with the commands in this report, and treat the other engines' clean results as evidence about their own abstractions, not as contradicting proof.",
      );
      break;
    case "inconclusive":
      out.push(
        "No engine found a violation, but at least one check did not finish. An incomplete check is never a pass: read the warnings above to see which budget stopped which engine, then raise the budget or shrink the input.",
      );
      break;
    case "tool-error":
    case "configuration-error":
      out.push(
        "The invocation or a toolchain failed before checking completed. Fix the error above and run again; no verdict about the inputs can be drawn from this run.",
      );
      break;
  }
  out.push("");

  const notChecked = result.engines.flatMap((engine) =>
    engine.evidence.properties
      .filter((property) => property.status === "not-checked" || property.status === "inconclusive")
      .map((property) => `${ENGINE_NAME[engine.evidence.engine]}: ${property.description}`),
  );
  if (notChecked.length) {
    out.push("## What was not checked", "");
    for (const item of notChecked) out.push(`- ${item}`);
    out.push("");
  }

  const reproduce = result.engines.filter((engine) =>
    (engine.evidence.traces ?? []).length > 0,
  );
  if (reproduce.length) {
    out.push("## How to reproduce a failure", "");
    for (const engine of reproduce) {
      if (engine.evidence.engine === "spin") {
        const trail = engine.artifacts.find((artifact) => artifact === "counterexample.trail");
        if (trail)
          out.push(
            `- Spin: \`statechart replay --engine spin --model <model.pml> --trace <out>/spin/${trail}\`. The raw trail is preserved at \`<out>/spin/${trail}\`.`,
          );
      }
      if (engine.evidence.engine === "coyote") {
        const trace = engine.artifacts.find((artifact) => artifact === "trace.json");
        if (trace)
          out.push(
            `- Coyote: \`statechart replay --engine coyote --project <project.csproj> --trace <out>/coyote/${trace}\`. The deterministic schedule is preserved at \`<out>/coyote/${trace}\`.`,
          );
      }
    }
    out.push("");
  }

  out.push("## What to investigate next", "");
  switch (result.overall) {
    case "counterexample-found":
      out.push(
        "- Walk the counterexample above against the real code, one step per action. If the failure does not occur in the real system, the model or the test double is wrong: fix the abstraction before trusting either side.",
        "- Compare the failing interleaving with the other engine's run: a disagreement usually points at an abstraction gap, and that gap is the next thing to document.",
      );
      break;
    case "verified":
      out.push(
        "- A clean run does not prove the absence of bugs: raise the budgets (--iterations, --max-depth, --timeout) and add cases the models may leave out.",
        "- Keep the mapping between the model's actors and the implementation's methods up to date when the code changes.",
      );
      break;
    case "inconclusive":
      out.push(
        "- Raise or remove the budget that stopped the run, then verify again before drawing conclusions.",
      );
      break;
    default:
      out.push("- Fix the toolchain or the invocation, then run again.");
  }
  out.push("");
  return out;
};

export const report = (result: CombinedResult, replay: boolean): string =>
  `${reportLines(result, replay).join("\n")}\n`;
