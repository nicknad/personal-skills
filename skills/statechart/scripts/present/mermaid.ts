// Mermaid charts rendered from normalized evidence only.
//
// The legacy TLA+ chart keeps its own renderer (backends/mermaid.ts); this
// module draws the charts the new engines add: a structural model overview
// and the sequence of a counterexample. It never invents a transition the
// evidence does not contain.

import type { CombinedResult, EngineResult } from "../evidence/types.ts";

const sanitize = (id: string): string => id.replace(/[^A-Za-z0-9_.-]+/g, "_");

const esc = (text: string): string =>
  text
    .replaceAll("#", "#35;")
    .replaceAll(":", "#58;")
    .replaceAll("[", "#91;")
    .replaceAll("]", "#93;");

const actorOf = (actor: string, seen: Set<string>): string => {
  let id = sanitize(actor);
  while (seen.has(id)) id = `${id}_`;
  seen.add(id);
  return id;
};

/**
 * The counterexample as a sequence diagram: one lane per actor, one note per
 * replayed event, in the order the replay printed them. Events come only from
 * a preserved trail or a replayed schedule; a run without a counterexample
 * writes no diagram.
 */
export const sequenceLines = (result: CombinedResult): string[] | undefined => {
  const traces = result.engines.flatMap((engine) => engine.evidence.traces ?? []);
  if (!traces.length) return undefined;
  const seen = new Set<string>();
  const actors = new Map<string, string>();
  for (const trace of traces)
    for (const event of trace.events) {
      if (!actors.has(event.actor)) actors.set(event.actor, actorOf(event.actor, seen));
    }
  const lines: string[] = ["sequenceDiagram"];
  for (const [actor, id] of actors) lines.push(`    participant ${id} as ${esc(actor)}`);
  for (const trace of traces) {
    lines.push(`    Note over ${[...actors.values()].join(",")}: ${esc(trace.id)} ${esc(trace.description ?? "")}`);
    for (const event of trace.events) {
      const id = actors.get(event.actor);
      if (id === undefined) continue;
      const detail = Object.entries(event.from ?? {})
        .map(([key, value]) => `${key}=${String(value)}`)
        .join(", ");
      lines.push(
        `    Note over ${id}: ${event.sequence}. ${esc(event.action)}${detail ? ` (${esc(detail)})` : ""}`,
      );
    }
  }
  return lines;
};

/** The processes and shared state a Promela model declares, as a flowchart. */
export const promelaModelLines = (modelText: string, modelName: string): string[] => {
  const globals: string[] = [];
  for (const match of modelText.matchAll(
    /^(int|bool|bit|byte|short|long|mtype|chan|unsigned)\s+([A-Za-z_][A-Za-z0-9_]*)/gm,
  ))
    globals.push(match[2]);

  // Inlines carry the steps that touch shared state, so each process's body
  // is expanded with the text of every inline it calls, transitively.
  const inlineBodies = new Map<string, string>();
  for (const match of modelText.matchAll(/inline\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*\{/g)) {
    const name = match[1];
    const start = modelText.indexOf("{", match.index ?? 0) + 1;
    let depth = 1;
    let end = start;
    for (; end < modelText.length && depth > 0; end++) {
      if (modelText[end] === "{") depth++;
      else if (modelText[end] === "}") depth--;
    }
    inlineBodies.set(name, modelText.slice(start, end - 1));
  }
  const expand = (body: string, seen: Set<string> = new Set()): string => {
    let out = body;
    for (const [name, inlineBody] of inlineBodies) {
      if (seen.has(name)) continue;
      if (new RegExp(`\\b${name}\\s*\\(`).test(body))
        out += expand(inlineBody, new Set([...seen, name]));
    }
    return out;
  };

  const procs: { name: string; body: string; active: boolean }[] = [];
  for (const match of modelText.matchAll(
    /(active\s+)?proctype\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*\{/g,
  )) {
    const start = match.index ?? 0;
    let depth = 1;
    let end = modelText.indexOf("{", start) + 1;
    for (; end < modelText.length && depth > 0; end++) {
      if (modelText[end] === "{") depth++;
      else if (modelText[end] === "}") depth--;
    }
    const body = expand(modelText.slice(modelText.indexOf("{", start) + 1, end - 1));
    procs.push({ name: match[2], body, active: match[1] !== undefined });
  }
  const label = modelName.replaceAll("\\", "/").split("/").pop() ?? modelName;
  const lines = ["flowchart LR"];
  lines.push(`    subgraph model["${esc(label)}"]`);
  for (const proc of procs) lines.push(`        ${sanitize(proc.name)}[${esc(proc.name)}]`);
  for (const global of globals) lines.push(`        ${sanitize(`g_${global}`)}([("${esc(global)}")])`);
  lines.push("    end");
  for (const proc of procs)
    for (const global of globals)
      if (new RegExp(`\\b${global}\\b`).test(proc.body))
        lines.push(`    ${sanitize(proc.name)} --> ${sanitize(`g_${global}`)}`);
  return lines;
};

/** The test methods a Coyote run selected, as a flowchart of the assembly. */
export const coyoteModelLines = (engine: EngineResult, projectName: string): string[] => {
  const lines = ["flowchart LR"];
  lines.push(`    project["${esc(projectName)}"]`);
  for (const property of engine.evidence.properties) {
    const method = property.id.replace(/^coyote-test:/, "");
    lines.push(`    ${sanitize(method)}["${esc(method)}"]`);
    lines.push(`    project --> ${sanitize(method)}`);
  }
  return lines;
};

/** model.mmd: every engine's structural overview in one flowchart. */
export const modelLines = (result: CombinedResult, inputs: { path: string; kind: string; text?: string }[]): string[] | undefined => {
  const subgraphs: string[] = [];
  for (const input of inputs) {
    if (input.kind === "promela" && input.text !== undefined)
      subgraphs.push(...promelaModelLines(input.text, input.path));
    else if (input.kind === "csproj")
      for (const engine of result.engines)
        if (engine.evidence.engine === "coyote" && engine.evidence.properties.length)
          subgraphs.push(...coyoteModelLines(engine, input.path));
  }
  if (!subgraphs.length) return undefined;
  const merged = new Set<string>();
  const out: string[] = ["flowchart LR"];
  for (const line of subgraphs) {
    const trimmed = line.trim();
    if (trimmed === "flowchart LR") continue;
    if (merged.has(trimmed)) continue;
    merged.add(trimmed);
    out.push(line);
  }
  return out;
};
