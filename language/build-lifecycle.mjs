#!/usr/bin/env node
// Build the ticket lifecycle page from the current skill set.
// Usage: node language/build-lifecycle.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => JSON.parse(readFileSync(join(here, name), "utf8").replace(/^\uFEFF/, ""));

const spec = read("ticket-lifecycle.json");
const labels = read("labels.json");
const enrichment = read("enrichment.json");
const language = read("language-data.json");
const groups = read("group-keywords.json");
const template = readFileSync(join(here, "lifecycle-template.html"), "utf8");

const labelBy = new Map(labels.map((l) => [l.skill, l]));
const enrichBy = new Map(enrichment.map((e) => [e.skill, e]));
const dataBy = new Map(language.skills.map((s) => [s.skill, s]));
const colorBy = Object.fromEntries(groups.groups.map((g) => [g.id, g.color]));
const nameBy = Object.fromEntries(groups.groups.map((g) => [g.id, g.name]));

const stateById = new Map();
for (const state of spec.states) {
  if (stateById.has(state.id)) throw new Error(`Duplicate state id: ${state.id}`);
  if (state.kind !== "state" && state.kind !== "branch") {
    throw new Error(`State ${state.id} has unknown kind: ${state.kind}`);
  }
  stateById.set(state.id, state);
}
for (const state of spec.states) {
  if (state.kind === "branch") {
    if (!state.parent) throw new Error(`Branch ${state.id} has no parent.`);
    const parent = stateById.get(state.parent);
    if (!parent) throw new Error(`State ${state.id} has missing parent: ${state.parent}`);
    if (parent.kind !== "state") throw new Error(`State ${state.id} parent ${state.parent} is not a spine state.`);
  }
}
for (const transition of spec.transitions) {
  if (!stateById.has(transition.from) || !stateById.has(transition.to)) {
    throw new Error(`Transition references a missing state: ${transition.from} -> ${transition.to}`);
  }
}

const skillReuse = new Map();
const keywordReuse = new Map();

const states = spec.states.map((state) => {
  const seen = new Set();
  for (const id of state.skills) {
    if (!labelBy.has(id) || !enrichBy.has(id) || !dataBy.has(id)) throw new Error(`Missing skill data for ${id}`);
    if (seen.has(id)) throw new Error(`Duplicate skill ${id} in state ${state.id}`);
    seen.add(id);
    if (!skillReuse.has(id)) skillReuse.set(id, new Set());
    skillReuse.get(id).add(state.id);
  }
  const seenKeywords = new Set();
  for (const term of state.keywords) {
    if (seenKeywords.has(term)) throw new Error(`Duplicate keyword ${term} in state ${state.id}`);
    seenKeywords.add(term);
    if (!keywordReuse.has(term)) keywordReuse.set(term, new Set());
    keywordReuse.get(term).add(state.id);
  }

  const skillMeta = state.skills.map((id) => {
    const e = enrichBy.get(id);
    const l = labelBy.get(id);
    return {
      id,
      cluster: e.cluster,
      clusterName: nameBy[e.cluster] || e.cluster,
      color: colorBy[e.cluster] || "#64748b",
      tone: e.tone,
      useCase: e.useCase,
      job: l.job,
      layer: l.layer
    };
  });

  const transitions = spec.transitions
    .filter((t) => t.from === state.id || t.to === state.id)
    .map((t) => ({ ...t, fromName: stateById.get(t.from).name, toName: stateById.get(t.to).name }));

  return {
    ...state,
    parentName: state.parent ? stateById.get(state.parent).name : null,
    skillMeta,
    transitions
  };
});

const reuseSkills = [...skillReuse.entries()]
  .map(([id, stateIds]) => {
    const e = enrichBy.get(id);
    const l = labelBy.get(id);
    return {
      id,
      count: stateIds.size,
      states: [...stateIds],
      stateNames: [...stateIds].map((sid) => stateById.get(sid).name),
      cluster: e.cluster,
      color: colorBy[e.cluster] || "#64748b",
      job: l.job
    };
  })
  .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));

const reuseKeywords = [...keywordReuse.entries()]
  .map(([term, stateIds]) => ({
    term,
    count: stateIds.size,
    states: [...stateIds],
    stateNames: [...stateIds].map((sid) => stateById.get(sid).name)
  }))
  .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));

const usedSkills = new Set(states.flatMap((s) => s.skills));
const unused = labels.map((l) => l.skill).filter((id) => !usedSkills.has(id));
if (unused.length) console.warn(`Unmapped skills: ${unused.join(", ")}`);

const data = {
  totals: {
    states: states.length,
    spine: states.filter((s) => s.kind === "state").length,
    branches: states.filter((s) => s.kind === "branch").length,
    skills: usedSkills.size,
    keywords: keywordReuse.size,
    repeatedSkills: reuseSkills.filter((s) => s.count > 1).length,
    repeatedKeywords: reuseKeywords.filter((k) => k.count > 1).length
  },
  states,
  transitions: spec.transitions,
  colors: colorBy,
  clusterNames: nameBy,
  reuse: {
    skills: reuseSkills,
    keywords: reuseKeywords
  }
};

const html = template.replace("/*__DATA__*/", () => JSON.stringify(data).replace(/</g, "\\u003c"));
writeFileSync(join(here, "ticket-lifecycle.html"), html);

console.log("Wrote language/ticket-lifecycle.html");
console.log(`  ${data.totals.states} states (${data.totals.spine} spine, ${data.totals.branches} branches)`);
console.log(`  ${data.totals.skills} skills, ${data.totals.keywords} keywords`);
console.log(`  ${data.totals.repeatedSkills} repeated skills, ${data.totals.repeatedKeywords} repeated keywords`);
if (unused.length) console.log(`  unmapped: ${unused.join(", ")}`);
