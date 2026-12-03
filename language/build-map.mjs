#!/usr/bin/env node
// Build the standalone skill atlas from labels, enrichment, relations, and the language audit.
// Usage: node language/build-map.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => JSON.parse(readFileSync(join(here, name), "utf8").replace(/^\uFEFF/, ""));

const labels = read("labels.json");
const enrichment = read("enrichment.json");
const relations = read("relations.json");
const language = read("language-data.json");
const template = readFileSync(join(here, "map-template.html"), "utf8");

const labelBy = new Map(labels.map((l) => [l.skill, l]));
const enrichBy = new Map(enrichment.map((e) => [e.skill, e]));
const dataBy = new Map(language.skills.map((s) => [s.skill, s]));

const CLUSTERS = {
  frame: {
    name: "Frame",
    color: "#0ea5e9",
    blurb: "Decide what the problem is before building: deepen the task, name the terms, test the premise, choose the data shape."
  },
  build: {
    name: "Build",
    color: "#10b981",
    blurb: "Rules that fire while code is written: boundaries, domain shape, smallest diff, idempotency, root causes."
  },
  evidence: {
    name: "Prove",
    color: "#f59e0b",
    blurb: "Establish that the work is correct: drive the app, model the design, measure the number, keep the check honest."
  },
  explain: {
    name: "Explain",
    color: "#ec4899",
    blurb: "Build understanding in a human: explain how, why, teach, tutor, and restate plainly."
  },
  write: {
    name: "Write",
    color: "#64748b",
    blurb: "Keep prose and vocabulary consistent: cut AI tells, apply a writing standard, maintain the glossary."
  },
  coordinate: {
    name: "Coordinate",
    color: "#7c3aed",
    blurb: "Run the human-agent collaboration: checkpoints, working conventions, and generated mode skills."
  }
};
const CLUSTER_ORDER = ["frame", "build", "evidence", "explain", "write", "coordinate"];
const CHECK_COUNT = language.hardRuleViolations?.length ?? 0;

const SHORT = {
  "automate-me": "automate-me",
  "hitl-mode": "hitl-mode",
  "benchmark-checklist": "benchmark",
  "principle-explain-the-number": "explain-number",
  "principle-verify-it-works": "verify-it-works",
  "principle-test-behavior-not-implementation": "test-behavior",
  "principle-separate-before-serializing-shared-state": "separate-state",
  "principle-encode-lessons-in-structure": "encode-lessons",
  "principle-encode-the-domain": "encode-domain",
  "principle-exhaust-the-design-space": "exhaust-design",
  "principle-attack-the-premise": "attack-premise",
  "principle-boundary-discipline": "boundary",
  "principle-foundational-thinking": "foundational",
  "principle-laziness-protocol": "laziness",
  "principle-make-operations-idempotent": "idempotent",
  "principle-sequence-verifiable-units": "sequence-units",
  "principle-subtract-before-you-add": "subtract",
  "principle-fix-root-causes": "fix-root",
  "create-verification-skill": "create-verification",
  "maintain-verification-skill": "maintain-verification",
  "create-formal-verification-skill": "create-formal",
  "maintain-formal-verification-skill": "maintain-formal",
  "technical-writing": "technical-writing",
  "ubiquitous-language": "ubiquitous-language",
  "socratic-tutor": "socratic-tutor",
  "statechart": "statechart",
  "statechart-tla": "sc-tla",
  "statechart-lean": "sc-lean",
  "statechart-coyote": "sc-coyote",
  "statechart-spin": "sc-spin"
};

const skills = [];
for (const label of labels) {
  const e = enrichBy.get(label.skill);
  const d = dataBy.get(label.skill);
  if (!e) throw new Error(`Missing enrichment for ${label.skill}`);
  if (!d) throw new Error(`Missing language data for ${label.skill}`);
  skills.push({
    skill: label.skill,
    short: SHORT[label.skill] || label.skill.replace(/^principle-/, ""),
    layer: label.layer,
    job: label.job,
    audience: label.audience,
    voice: label.voice,
    tone: e.tone,
    useCase: e.useCase,
    cluster: e.cluster,
    challenge: e.challenge,
    problem: e.problem,
    words: d.words,
    distinctive: d.distinctive.map((x) => x.term)
  });
}
skills.sort((a, b) => a.cluster.localeCompare(b.cluster) || a.skill.localeCompare(b.skill));

// Cosine similarity over the content terms stored by analyze.mjs.
const vectors = new Map();
for (const d of language.skills) {
  const entries = Object.entries(d.terms || {}).filter(([, n]) => n > 0);
  const norm = Math.sqrt(entries.reduce((sum, [, n]) => sum + n * n, 0)) || 1;
  vectors.set(d.skill, { entries, norm });
}

const simPairs = [];
const names = skills.map((s) => s.skill);
for (let i = 0; i < names.length; i++) {
  for (let j = i + 1; j < names.length; j++) {
    const a = vectors.get(names[i]);
    const b = vectors.get(names[j]);
    if (!a || !b) continue;
    const small = a.entries.length < b.entries.length ? a : b;
    const large = small === a ? b : a;
    const largeMap = new Map(large.entries);
    let dot = 0;
    for (const [term, n] of small.entries) dot += n * (largeMap.get(term) || 0);
    const score = dot / (a.norm * b.norm);
    if (score > 0.18) simPairs.push({ source: names[i], target: names[j], score: Number(score.toFixed(3)) });
  }
}
simPairs.sort((a, b) => b.score - a.score);

const nearest = new Map(names.map((n) => [n, []]));
const simEdges = [];
const seenSim = new Set();
for (const pair of simPairs) {
  let added = false;
  if (nearest.get(pair.source).length < 2) {
    nearest.get(pair.source).push({ skill: pair.target, score: pair.score });
    added = true;
  }
  if (nearest.get(pair.target).length < 2) {
    nearest.get(pair.target).push({ skill: pair.source, score: pair.score });
    added = true;
  }
  if (added) {
    const key = [pair.source, pair.target].sort().join("|");
    if (!seenSim.has(key)) {
      seenSim.add(key);
      simEdges.push(pair);
    }
  }
}
for (const s of skills) s.nearest = nearest.get(s.skill) || [];

const totalWords = skills.reduce((sum, s) => sum + s.words, 0);
const clusterStats = CLUSTER_ORDER.map((id) => {
  const members = skills.filter((s) => s.cluster === id);
  return {
    id,
    ...CLUSTERS[id],
    count: members.length,
    words: members.reduce((sum, s) => sum + s.words, 0),
    avgWords: Math.round(members.reduce((sum, s) => sum + s.words, 0) / members.length),
    skills: members.map((s) => s.skill)
  };
});

const countBy = (key) => {
  const map = new Map();
  for (const s of skills) {
    const k = s[key];
    if (!map.has(k)) map.set(k, { id: k, count: 0, words: 0, skills: [] });
    const row = map.get(k);
    row.count++;
    row.words += s.words;
    row.skills.push(s.skill);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
};

const toneStats = countBy("tone");
const useCaseStats = countBy("useCase");

const matrix = {};
for (const s of skills) {
  const key = `${s.tone}|${s.useCase}`;
  if (!matrix[key]) matrix[key] = [];
  matrix[key].push(s.skill);
}

const degree = new Map(names.map((n) => [n, 0]));
for (const edge of relations) {
  degree.set(edge.source, (degree.get(edge.source) || 0) + 1);
  degree.set(edge.target, (degree.get(edge.target) || 0) + 1);
}
const hubRows = [...degree.entries()].sort((a, b) => b[1] - a[1]);
const hubSkill = (name) => skills.find((s) => s.skill === name);

const evidence = clusterStats.find((c) => c.id === "evidence");
const frame = clusterStats.find((c) => c.id === "frame");
const build = clusterStats.find((c) => c.id === "build");
const explain = clusterStats.find((c) => c.id === "explain");
const write = clusterStats.find((c) => c.id === "write");
const coordinate = clusterStats.find((c) => c.id === "coordinate");
const governed = relations.filter((r) => r.source === "hitl-mode" && r.type === "governs").length;
const engineBases = relations.filter((r) => r.target === "statechart" && r.type === "loads").length;

const conclusions = [
  {
    title: "Prove is the center of gravity",
    body: `${evidence.count} of ${skills.length} skills and ${Math.round((evidence.words / totalWords) * 100)}% of all words sit in the Prove cluster. The repo is built more around establishing correctness than around writing, explaining, or coordinating.`
  },
  {
    title: "Two speeds, not one style",
    body: `Frame and Build average ${Math.round((frame.avgWords + build.avgWords) / 2)} words per skill. Prove averages ${evidence.avgWords}. The rules are short and judgmental; the evidence workflows are long and procedural.`
  },
  {
    title: "Tone follows the job",
    body: `All ${toneStats.find((t) => t.id === "advisory").count} principles are advisory. All ${toneStats.find((t) => t.id === "procedural").count} create, maintain, and engine workflows are procedural. The ${explain.count} explanation skills are explanatory or pedagogical. Tone leakage is low.`
  },
  {
    title: "The graph has two hubs",
    body: `hitl-mode loads ${governed} principles. statechart is the base for ${engineBases} engines. The only lifecycle handoffs are create-verification to maintain-verification and create-formal to maintain-formal.`
  },
  {
    title: "Write is small but load-bearing",
    body: `${write.count} skills carry the vocabulary. unslop is called by automate-me and technical-writing. ubiquitous-language supplies the shared terms that the rest of the corpus uses.`
  },
  {
    title: "Drift is lexical, not tonal",
    body: `The hard-rule check reports ${CHECK_COUNT} violations. They cluster in person nouns, taxonomy terms, and evidence nouns, while the tone and use-case labels are internally consistent. The alignment problem is naming, not voice.`
  },
  {
    title: "What this map cannot conclude",
    body: "This is design intent plus lexical similarity. It cannot say which skills work. Effectiveness needs session outcomes, success rates, review time, or failure data. Use the map to find structural gaps, not to rank quality."
  }
];

const model = {
  generatedAt: new Date().toISOString(),
  totals: {
    skills: skills.length,
    words: totalWords,
    relations: relations.length,
    similarityEdges: simEdges.length,
    check: CHECK_COUNT
  },
  clusters: clusterStats,
  clusterOrder: CLUSTER_ORDER,
  tones: toneStats,
  useCases: useCaseStats,
  skills,
  relations,
  similarity: simEdges,
  matrix,
  conclusions,
  hubs: hubRows.slice(0, 6).map(([skill, degree]) => ({ skill, degree })),
  drift: {
    topWords: language.frequency.slice(0, 18).map(({ term, count, docFreq }) => ({ term, count, docFreq })),
    variants: Object.fromEntries(
      Object.entries(language.variants).map(([group, value]) => [group, Object.entries(value.totals).slice(0, 8)])
    ),
    personNouns: language.personNouns
      .filter((r) => r.user + r.users + r.operator + r.operators + r.human + r.person + r.people + r.reader + r.learner > 0)
      .map((r) => ({ skill: r.skill, user: r.user + r.users, operator: r.operator + r.operators, human: r.human, person: r.person + r.people }))
  }
};

const html = template.replace("/*__DATA__*/", JSON.stringify(model).replace(/</g, "\\u003c"));
writeFileSync(join(here, "skill-map.html"), html);

console.log(`Wrote language/skill-map.html`);
console.log(`  ${skills.length} skills, ${totalWords} words, ${relations.length} explicit relations, ${simEdges.length} similarity edges`);
console.log(`  clusters: ${clusterStats.map((c) => `${c.name} ${c.count}`).join(", ")}`);
console.log(`  hubs: ${model.hubs.map((h) => `${h.skill} ${h.degree}`).join(", ")}`);
