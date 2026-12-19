import assert from "node:assert/strict";
import { test } from "node:test";
import { renderMermaid } from "../mermaid.ts";
import { renderReport, prBullets } from "../report.ts";
import { resultOf, sampleGraphs } from "./helpers.ts";

test("maps changed nodes and edges to Mermaid with text badges and line styles", () => {
  const { base, head } = sampleGraphs();
  const result = resultOf(base, head);
  assert.equal(
    renderMermaid(result),
    [
      "flowchart LR",
      '  n0["[NEW] src/api"]',
      '  n1["[MOD] src/core"]',
      '  n2["[DEL] src/old"]',
      '  n3["src/web"]',
      '  n0 -->|"[NEW] import"| n1',
      '  n1 ==>|"[MOD] import"| n3',
      '  n3 -.->|"[DEL] import"| n2',
      "",
    ].join("\n"),
  );
});

test("Mermaid output is deterministic", () => {
  const { base, head } = sampleGraphs();
  const result = resultOf(base, head);
  assert.equal(renderMermaid(result), renderMermaid(result));
});

test("empty changes render a note instead of an invented graph", () => {
  const graph = { components: [], edges: [] };
  const result = resultOf(graph, graph);
  assert.equal(renderMermaid(result), 'flowchart LR\n  note["No structural changes detected"]\n');
});

test("labels with quotes, pipes, and control characters are made safe", () => {
  const graph = {
    components: [{ id: "src/\"api\"|x\ny", files: [{ path: "src/a.ts", sha256: "a".repeat(64) }] }],
    edges: [],
  };
  const result = resultOf({ components: [], edges: [] }, graph);
  const mermaid = renderMermaid(result);
  assert.ok(mermaid.includes('["[NEW] src/\'api\'/x y"]'));
  assert.ok(!mermaid.includes('"api"'));
});

test("PR bullets and report summarize only the computed result", () => {
  const { base, head } = sampleGraphs();
  const result = resultOf(base, head);
  assert.deepEqual(prBullets(result), [
    "- Added: 1 component: `src/api`; 1 import dependency.",
    "- Modified: 1 component: `src/core`; 1 import dependency.",
    "- Removed: 1 component: `src/old`; 1 import dependency.",
  ]);
  const report = renderReport(result);
  assert.match(report, /^# Architecture diff/);
  assert.match(report, /- \[NEW\] `src\/api`/);
  assert.match(report, /- \[MOD\] `src\/core` -> `src\/web` \(import\) - added `src\/core\/b\.ts:2` `\.\.\/web\/page`/);
  assert.match(report, /- \[DEL\] `src\/web` -> `src\/old`/);
  assert.match(report, /Context nodes: `src\/web`/);
});
