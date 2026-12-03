#!/usr/bin/env node
// Build the group-circle visualization from curated group vocabulary.
// Usage: node language/build-circles.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const read = (name) => JSON.parse(readFileSync(join(here, name), "utf8").replace(/^\uFEFF/, ""));

const spec = read("group-keywords.json");
const labels = read("labels.json");
const enrichment = read("enrichment.json");
const template = readFileSync(join(here, "circles-template.html"), "utf8");

const enrichBy = new Map(enrichment.map((e) => [e.skill, e]));
const labelBy = new Map(labels.map((l) => [l.skill, l]));
const groupIds = new Set(spec.groups.map((g) => g.id));

for (const id of spec.order) {
  if (!groupIds.has(id)) throw new Error(`Order id not in groups: ${id}`);
}
for (const overlap of spec.overlaps) {
  if (!groupIds.has(overlap.a) || !groupIds.has(overlap.b)) {
    throw new Error(`Overlap references a missing group: ${overlap.a}/${overlap.b}`);
  }
}

const labelsAndEnrichment = labels.map((l) => {
  const e = enrichBy.get(l.skill);
  if (!e) throw new Error(`Missing enrichment for ${l.skill}`);
  return { skill: l.skill, layer: l.layer, cluster: e.cluster, tone: e.tone, useCase: e.useCase };
});

const groups = spec.groups.map((group) => {
  const skills = labelsAndEnrichment.filter((s) => s.cluster === group.id).map((s) => s.skill).sort();
  return { ...group, skills };
});

const CX = 500;
const CY = 500;
const RING = 255;
const RADIUS = 210;
const positions = {};
spec.order.forEach((id, index) => {
  const angle = ((-90 + index * 60) * Math.PI) / 180;
  positions[id] = {
    x: Number((CX + RING * Math.cos(angle)).toFixed(1)),
    y: Number((CY + RING * Math.sin(angle)).toFixed(1)),
    angle: -90 + index * 60
  };
});

const adjacent = spec.order.map((id, index) => {
  const other = spec.order[(index + 1) % spec.order.length];
  return { a: id, b: other };
});

const data = {
  generatedAt: new Date().toISOString(),
  totals: {
    groups: groups.length,
    skills: labels.length,
    keywords: groups.reduce((sum, g) => sum + g.keywords.length, 0),
    overlaps: spec.overlaps.length
  },
  order: spec.order,
  groups,
  overlaps: spec.overlaps,
  positions,
  radius: RADIUS,
  adjacent
};

const html = template.replace("/*__DATA__*/", JSON.stringify(data).replace(/</g, "\\u003c"));
writeFileSync(join(here, "group-circles.html"), html);

console.log("Wrote language/group-circles.html");
console.log(`  ${groups.length} groups, ${data.totals.keywords} keywords, ${spec.overlaps.length} pair overlaps`);
for (const g of groups) console.log(`  ${g.name.padEnd(10)} ${String(g.skills.length).padStart(2)} skills  ${g.keywords.length} keywords`);
