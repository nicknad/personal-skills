#!/usr/bin/env node
// Language audit for the personal-skills corpus.
// Usage: node language/analyze.mjs [--json]
// Reads every skills/*/SKILL.md (not nested reference or prototype copies),
// writes language/language-data.json, and prints a summary.

import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const skillsDir = join(root, "skills");
const outFile = join(root, "language", "language-data.json");
const labelsFile = join(root, "language", "labels.json");

const STOP = new Set(`
a about above after again against all also am an and any are aren't as at be because been before being below between both but by
can can't cannot could couldn't did didn't do does doesn't doing don't down during each few for from further had hadn't has hasn't
have haven't having he he'd he'll he's her here here's hers herself him himself his how how's i i'd i'll i'm i've if in into is
isn't it it's its itself let's me more most mustn't my myself no nor not of off on once only or other ought our ours ourselves out
over own same shan't she she'd she'll she's should shouldn't so some such than that that's the their theirs them themselves then
there there's these they they'd they'll they're they've this those through to too under until up very was wasn't we we'd we'll
we're we've were weren't what what's when when's where where's which while who who's whom why why's with won't would wouldn't
you you'd you'll you're you've your yours yourself yourselves
s t re ve ll d m
dont doesnt didnt isnt arent wasnt werent hasnt havent wont cant couldnt shouldnt wouldnt
youre youve youll youd weve ive im theyre thats whats heres theres lets
`.split(/\s+/).filter(Boolean));

const PROPER = new Set(`
tla lean coyote spin promela mermaid pele node bun deno windows java cli json api yaml adr adrs glossary readme pr prs ci ui tui
pty http cdp smt net sql cpu gpu i o opencode agent skills cursor playwright cypress docker linux macos github git
diátaxis google english global
`.split(/\s+/).filter(Boolean));

const BANNED = [
  "additionally", "crucial", "delve", "enhance", "foster", "landscape", "pivotal",
  "showcase", "testament", "underscore", "vibrant", "leverage", "utilize", "utilise",
  "robust", "seamless", "simply", "easy", "quickly", "comprehensive", "holistic",
  "paradigm", "substrate", "scaffolding", "north star", "flywheel"
];

const VARIANTS = {
  "person noun": ["user", "users", "operator", "operators", "human", "humans", "person", "people", "reader", "readers", "learner", "learners"],
  "verify family": ["verify", "verifies", "verified", "verifying", "verification", "verifications", "prove", "proves", "proved", "proven", "proving", "proof", "proofs", "check", "checks", "checked", "checking", "validate", "validates", "validated", "validation", "confirm", "confirms", "confirmed", "assert", "asserts", "asserted", "assertion", "test", "tests", "tested", "testing"],
  "finding noun": ["bug", "bugs", "finding", "findings", "failure", "failures", "fail", "fails", "failed", "issue", "issues", "gap", "gaps", "defect", "defects", "drift", "regression", "regressions"],
  "evidence noun": ["evidence", "artifact", "artifacts", "artefact", "artefacts", "proof", "proofs", "result", "results", "output", "outputs"],
  "work item": ["task", "tasks", "prompt", "prompts", "request", "requests", "description", "descriptions", "question", "questions", "goal", "goals", "job", "jobs", "instruction", "instructions"],
  "code container": ["repo", "repos", "repository", "repositories", "codebase", "codebases", "project", "projects", "checkout", "workspace", "workspaces", "code"],
  "skill kind": ["skill", "skills", "mode", "modes", "leaf", "leaves", "engine", "engines", "base", "bases", "subagent", "subagents", "agent", "agents", "child", "children"],
  "run noun": ["run", "runs", "ran", "running", "pass", "passes", "passed", "passing", "trial", "trials", "iteration", "iterations", "attempt", "attempts", "session", "sessions"],
  "report verb": ["report", "reports", "reported", "reporting", "hand off", "hand-off", "handoff", "present", "presents", "presented", "presenting", "reply", "replies", "replied", "tell", "tells", "told", "say", "says", "said", "state", "states", "stated"],
  "change noun": ["change", "changes", "changed", "diff", "diffs", "edit", "edits", "edited", "update", "updates", "updated", "fix", "fixes", "fixed", "rewrite", "rewrites", "rewritten"],
  "measure noun": ["measure", "measures", "measured", "measurement", "measurements", "metric", "metrics", "number", "numbers", "benchmark", "benchmarks", "performance", "speedup", "speedups", "latency", "throughput"],
  "formal noun": ["model", "models", "modelled", "modeled", "property", "properties", "invariant", "invariants", "verifier", "verifiers", "checker", "checkers", "theorem", "theorems"]
};

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formRegex(form) {
  return new RegExp(`(?<![\\w-])${escapeRe(form)}(?![\\w-])`, "gi");
}

function parseFrontmatter(raw) {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!match) return { data: {}, body: raw, frontmatter: "" };
  const text = match[1];
  const data = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1).replace(/\\"/g, '"');
    }
    data[m[1]] = value;
  }
  return { data, body: raw.slice(match[0].length), frontmatter: text };
}

function proseOf(body) {
  return body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`[^`]*`/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^\s{0,3}#{1,6}\s*/gm, "")
    .replace(/[*_~]/g, " ");
}

function tokensOf(text) {
  return (text.toLowerCase().replace(/['’]/g, "").match(/[a-z][a-z0-9]*(?:-[a-z0-9]+)*/g) || []);
}

function sentencesOf(text) {
  return text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?])\s+(?=[A-Z"'(])/)
    .map((s) => s.trim())
    .filter((s) => s.length > 20);
}

const skills = readdirSync(skillsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .filter((name) => existsSync(join(skillsDir, name, "SKILL.md")))
  .sort();

const labels = JSON.parse(readFileSync(labelsFile, "utf8"));
const labelBySkill = new Map(labels.map((l) => [l.skill, l]));
const missingLabels = skills.filter((s) => !labelBySkill.has(s));
const extraLabels = labels.map((l) => l.skill).filter((s) => !skills.includes(s));
if (missingLabels.length || extraLabels.length) {
  console.error("Label mismatch.");
  if (missingLabels.length) console.error(`  missing: ${missingLabels.join(", ")}`);
  if (extraLabels.length) console.error(`  extra:   ${extraLabels.join(", ")}`);
  process.exit(1);
}

const corpus = {
  generatedAt: new Date().toISOString(),
  skillCount: skills.length,
  skills: [],
  totalWords: 0,
  totalProseWords: 0,
  frequency: [],
  bigrams: [],
  trigrams: [],
  variants: {},
  style: {},
  headings: []
};

const globalCounts = new Map();
const globalDocFreq = new Map();
const globalBigrams = new Map();
const globalBigramDocs = new Map();
const globalTrigrams = new Map();
const globalTrigramDocs = new Map();
const variantSkills = {};
for (const name of Object.keys(VARIANTS)) variantSkills[name] = {};
const countStore = new Map();

for (const skill of skills) {
  const raw = readFileSync(join(skillsDir, skill, "SKILL.md"), "utf8");
  const { data, body } = parseFrontmatter(raw);
  const prose = proseOf(body);
  const allWords = tokensOf(`${data.description || ""} ${prose}`);
  const proseWords = tokensOf(prose);
  const content = allWords.filter((w) => !STOP.has(w) && w.length > 2);
  const counts = new Map();
  for (const w of content) counts.set(w, (counts.get(w) || 0) + 1);
  countStore.set(skill, counts);
  const unique = new Set(content);

  for (const w of allWords) globalCounts.set(w, (globalCounts.get(w) || 0) + 1);
  for (const w of unique) globalDocFreq.set(w, (globalDocFreq.get(w) || 0) + 1);

  const rawTokens = tokensOf(`${data.description || ""} ${prose}`);
  for (let i = 0; i < rawTokens.length - 1; i++) {
    const bg = `${rawTokens[i]} ${rawTokens[i + 1]}`;
    globalBigrams.set(bg, (globalBigrams.get(bg) || 0) + 1);
    if (!globalBigramDocs.has(bg)) globalBigramDocs.set(bg, new Set());
    globalBigramDocs.get(bg).add(skill);
  }
  for (let i = 0; i < rawTokens.length - 2; i++) {
    const tg = `${rawTokens[i]} ${rawTokens[i + 1]} ${rawTokens[i + 2]}`;
    globalTrigrams.set(tg, (globalTrigrams.get(tg) || 0) + 1);
    if (!globalTrigramDocs.has(tg)) globalTrigramDocs.set(tg, new Set());
    globalTrigramDocs.get(tg).add(skill);
  }

  const headings = [];
  let inFence = false;
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*```/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    const m = line.match(/^(#{1,6})\s+(.*)$/);
    if (m) headings.push({ level: m[1].length, text: m[2].trim() });
  }

  const variantCounts = {};
  for (const [group, forms] of Object.entries(VARIANTS)) {
    let total = 0;
    const per = {};
    for (const form of forms) {
      const matches = prose.match(formRegex(form)) || [];
      if (matches.length) per[form] = matches.length;
      total += matches.length;
    }
    variantCounts[group] = { total, forms: per };
    if (total > 0) {
      if (!variantSkills[group][skill]) variantSkills[group][skill] = 0;
      variantSkills[group][skill] += total;
    }
  }

  const you = (prose.match(/\byou\b|\byour\b|\byou're\b|\byou'll\b/gi) || []).length;
  const imperative = (prose.match(/\b(must|never|always|do not|don't|use|write|run|keep|stop|choose|pick|make)\b/gi) || []).length;
  const modality = {
    must: (prose.match(/\bmust\b/gi) || []).length,
    should: (prose.match(/\bshould\b/gi) || []).length,
    may: (prose.match(/\bmay\b/gi) || []).length,
    never: (prose.match(/\bnever\b/gi) || []).length,
    always: (prose.match(/\balways\b/gi) || []).length
  };

  const dashes = {
    em: (prose.match(/—/g) || []).length,
    en: (prose.match(/–/g) || []).length,
    hyphenAsDash: (prose.match(/[A-Za-z0-9)"]\s+-\s+[A-Za-z0-9("]/g) || []).length
  };
  const banned = {};
  for (const word of BANNED) {
    const n = (prose.match(new RegExp(`\\b${escapeRe(word)}\\b`, "gi")) || []).length;
    if (n) banned[word] = n;
  }
  const sentences = sentencesOf(prose);
  const sentenceWords = sentences.map((s) => (s.match(/[a-z][a-z0-9'-]*/gi) || []).length);
  const avgSentence = sentenceWords.length ? sentenceWords.reduce((a, b) => a + b, 0) / sentenceWords.length : 0;
  const maxSentence = sentenceWords.length ? Math.max(...sentenceWords) : 0;

  // Title-case heuristic: any non-first word capitalised that is not a known proper noun.
  const titleCaseHeadings = headings.filter((h) => {
    const cleaned = h.text
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/^\d+\.\s*/, "")
      .replace(/^[A-Za-z][\w-]*:\s*/, "");
    const words = cleaned.replace(/[^\w\s'+-]/g, " ").split(/\s+/).filter(Boolean);
    return words.slice(1).some((w) => {
      const bare = w.toLowerCase().replace(/[^a-z0-9+.-]/g, "");
      return /^[A-Z]/.test(w) && !PROPER.has(bare) && !/^[A-Z][A-Z0-9_.+-]*$/.test(w);
    });
  });

  const firstSentence = (body.replace(/^#.*$/gm, "").match(/[^\n]+/) || [""])[0].trim();

  corpus.skills.push({
    skill,
    label: labelBySkill.get(skill) || null,
    name: data.name || skill,
    description: data.description || "",
    words: allWords.length,
    proseWords: proseWords.length,
    headings,
    titleCaseHeadings,
    distinctive: [],
    terms: Object.fromEntries(counts),
    variants: variantCounts,
    style: {
      you,
      imperative,
      modality,
      dashes,
      banned,
      semicolons: (prose.match(/;/g) || []).length,
      etc: (prose.match(/\betc\./gi) || []).length,
      boldLabels: (prose.match(/\*\*[^*\n]+:\*\*/g) || []).length,
      sentenceCount: sentences.length,
      avgSentence: Number(avgSentence.toFixed(1)),
      maxSentence,
      firstSentence
    }
  });
  corpus.totalWords += allWords.length;
  corpus.totalProseWords += proseWords.length;
}

for (const entry of corpus.skills) {
  const counts = countStore.get(entry.skill);
  entry.distinctive = [...counts.entries()]
    .map(([term, count]) => ({ term, count, docFreq: globalDocFreq.get(term) || 1 }))
    .sort((a, b) => (b.count * Math.log(skills.length / (b.docFreq || 1))) - (a.count * Math.log(skills.length / (a.docFreq || 1))))
    .slice(0, 10);
}

const N = skills.length;
corpus.frequency = [...globalCounts.entries()]
  .filter(([w]) => !STOP.has(w) && w.length > 2)
  .map(([term, count]) => ({ term, count, docFreq: globalDocFreq.get(term) || 0 }))
  .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term))
  .slice(0, 120);

corpus.allFrequency = [...globalCounts.entries()]
  .filter(([w]) => !STOP.has(w) && w.length > 2)
  .map(([term, count]) => ({ term, count, docFreq: globalDocFreq.get(term) || 0 }))
  .sort((a, b) => b.count - a.count || a.term.localeCompare(b.term));

corpus.bigrams = [...globalBigrams.entries()]
  .filter(([, count]) => count >= 4)
  .map(([phrase, count]) => ({ phrase, count, docFreq: globalBigramDocs.get(phrase)?.size || 0 }))
  .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase))
  .slice(0, 80);

corpus.trigrams = [...globalTrigrams.entries()]
  .filter(([, count]) => count >= 3)
  .map(([phrase, count]) => ({ phrase, count, docFreq: globalTrigramDocs.get(phrase)?.size || 0 }))
  .sort((a, b) => b.count - a.count || a.phrase.localeCompare(b.phrase))
  .slice(0, 80);

for (const [group, forms] of Object.entries(VARIANTS)) {
  const perSkill = variantSkills[group];
  const totals = {};
  for (const skill of skills) {
    const s = corpus.skills.find((x) => x.skill === skill);
    for (const [form, n] of Object.entries(s.variants[group].forms)) {
      totals[form] = (totals[form] || 0) + n;
    }
  }
  corpus.variants[group] = {
    totals: Object.fromEntries(Object.entries(totals).sort((a, b) => b[1] - a[1])),
    skillsUsing: Object.fromEntries(Object.entries(perSkill).sort((a, b) => b[1] - a[1]))
  };
}

const styleTotals = {
  emDash: 0, enDash: 0, hyphenAsDash: 0, semicolons: 0, etc: 0, boldLabels: 0,
  you: 0, modality: { must: 0, should: 0, may: 0, never: 0, always: 0 }, banned: {}
};
for (const s of corpus.skills) {
  for (const key of ["emDash", "enDash", "hyphenAsDash", "semicolons", "etc", "boldLabels"]) {
    const source = key === "emDash" ? s.style.dashes.em : key === "enDash" ? s.style.dashes.en : key === "hyphenAsDash" ? s.style.dashes.hyphenAsDash : s.style[key];
    styleTotals[key] += source || 0;
  }
  styleTotals.you += s.style.you;
  for (const [k, v] of Object.entries(s.style.modality)) styleTotals.modality[k] += v;
  for (const [k, v] of Object.entries(s.style.banned)) styleTotals.banned[k] = (styleTotals.banned[k] || 0) + v;
}
corpus.style = styleTotals;
corpus.bannedHits = corpus.skills
  .filter((s) => Object.keys(s.style.banned).length)
  .map((s) => ({ skill: s.skill, hits: s.style.banned }));
corpus.personNouns = corpus.skills.map((s) => ({
  skill: s.skill,
  user: s.variants["person noun"].forms.user || 0,
  users: s.variants["person noun"].forms.users || 0,
  operator: s.variants["person noun"].forms.operator || 0,
  operators: s.variants["person noun"].forms.operators || 0,
  human: s.variants["person noun"].forms.human || 0,
  person: s.variants["person noun"].forms.person || 0,
  people: s.variants["person noun"].forms.people || 0,
  reader: s.variants["person noun"].forms.reader || 0,
  learner: s.variants["person noun"].forms.learner || 0
}));
corpus.titleCaseSkills = corpus.skills.filter((s) => s.titleCaseHeadings.length).map((s) => ({
  skill: s.skill,
  headings: s.titleCaseHeadings.map((h) => h.text)
}));

function collectViolations() {
  const violations = [];
  const add = (skill, rule, detail) => violations.push({ skill, rule, detail });
  const slash = /\/(statechart|create-[a-z-]+|maintain-[a-z-]+|reframe|technical-writing|hitl-mode|automate-me)\b/;
  const badPeople = ["operator", "operators", "human", "humans", "person", "people"];

  for (const s of corpus.skills) {
    const raw = readFileSync(join(skillsDir, s.skill, "SKILL.md"), "utf8");
    const { data, body } = parseFrontmatter(raw);
    const prose = `${data.description || ""} ${proseOf(body)}`;

    for (const word of badPeople) {
      const n = s.variants["person noun"].forms[word] || 0;
      const statechartRole = s.skill.startsWith("statechart") && (word === "operator" || word === "operators");
      if (n && !statechartRole && !(s.skill === "bro" && word === "human")) {
        add(s.skill, "person noun", `${word} x${n}`);
      }
    }
    if (s.style.dashes.em) add(s.skill, "em dash", `x${s.style.dashes.em}`);
    if (s.titleCaseHeadings.length) add(s.skill, "heading case", s.titleCaseHeadings.map((h) => h.text).join(" | "));
    const slashMatch = prose.match(slash);
    if (slashMatch) add(s.skill, "slash reference", slashMatch[0]);
    if (/\breal artifact\b/i.test(prose)) add(s.skill, "real artifact", "use the real thing or the real feature");
    if (/\bverify skill\b/i.test(prose)) add(s.skill, "verify skill", "use verification skill");
    if (/\bleaf skill\b|\bthe leaf\b/i.test(prose)) add(s.skill, "leaf skill", "use principle");
    if (/^##\s+Pass\b/m.test(body) || /\bLive pass\b/.test(body)) add(s.skill, "pass noun", "use routine or run");
  }
  return violations;
}

corpus.hardRuleViolations = collectViolations();
writeFileSync(outFile, JSON.stringify(corpus, null, 2) + "\n");

function table(rows, cols) {
  return rows.map((r) => cols.map((c) => String(r[c]).padEnd(12)).join(" ")).join("\n");
}

console.log(`Skills: ${N}   words: ${corpus.totalWords}   prose words: ${corpus.totalProseWords}`);
console.log(`\nTop content words (count / skills)`);
for (const f of corpus.frequency.slice(0, 40)) {
  console.log(`${f.term.padEnd(18)} ${String(f.count).padStart(4)}  ${String(f.docFreq).padStart(3)}`);
}
console.log(`\nTop bigrams`);
for (const f of corpus.bigrams.slice(0, 30)) {
  console.log(`${f.phrase.padEnd(30)} ${String(f.count).padStart(4)}  ${String(f.docFreq).padStart(3)}`);
}
console.log(`\nVariant groups`);
for (const [group, v] of Object.entries(corpus.variants)) {
  const top = Object.entries(v.totals).slice(0, 8).map(([k, n]) => `${k}:${n}`).join(", ");
  console.log(`${group.padEnd(16)} ${top}`);
}
console.log(`\nStyle totals`);
console.log(JSON.stringify(corpus.style, null, 2));
console.log(`\nTitle-case headings in ${corpus.titleCaseSkills.length} skills`);
for (const s of corpus.titleCaseSkills) console.log(`${s.skill}: ${s.headings.join(" | ")}`);

if (process.argv.includes("--check")) {
  const violations = corpus.hardRuleViolations;
  if (!violations.length) {
    console.log("\nCheck: no hard-rule violations.");
  } else {
    console.log(`\nCheck: ${violations.length} hard-rule violations.`);
    for (const v of violations) console.log(`${v.rule.padEnd(16)} ${v.skill.padEnd(44)} ${v.detail}`);
    process.exitCode = 1;
  }
}
