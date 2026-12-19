import assert from "node:assert/strict";
import { test } from "node:test";
import { diffGraphs, validateResult } from "../model.ts";
import { edge, filesOf, resultOf, sampleGraphs, site } from "./helpers.ts";

test("diffGraphs classifies components and edges by evidence", () => {
  const { base, head } = sampleGraphs();
  const diff = diffGraphs(base, head);
  assert.deepEqual(diff.components.added.map((node) => node.id), ["src/api"]);
  assert.deepEqual(diff.components.modified.map((node) => node.id), ["src/core"]);
  assert.deepEqual(diff.components.removed.map((node) => node.id), ["src/old"]);
  assert.deepEqual(diff.components.unchanged.map((node) => node.id), ["src/shared", "src/web"]);

  const modifiedCore = diff.components.modified[0];
  assert.ok(modifiedCore.status === "modified");
  assert.deepEqual(modifiedCore.changedFiles, ["src/core/a.ts"]);
  assert.deepEqual(modifiedCore.addedFiles, []);
  assert.deepEqual(modifiedCore.removedFiles, []);

  assert.deepEqual(diff.edges.added.map((item) => `${item.from}->${item.to}`), ["src/api->src/core"]);
  assert.deepEqual(diff.edges.modified.map((item) => `${item.from}->${item.to}`), ["src/core->src/web"]);
  assert.deepEqual(diff.edges.removed.map((item) => `${item.from}->${item.to}`), ["src/web->src/old"]);
  assert.deepEqual(
    diff.edges.unchanged.map((item) => `${item.from}->${item.to}`),
    ["src/shared->src/core", "src/web->src/shared"],
  );

  const modifiedEdge = diff.edges.modified[0];
  assert.ok(modifiedEdge.status === "modified");
  assert.deepEqual(modifiedEdge.addedSites, [site("src/core/b.ts", 2, "../web/page")]);
  assert.deepEqual(modifiedEdge.removedSites, []);

  const shifted = diff.edges.unchanged.find((item) => item.from === "src/shared")!;
  assert.equal(shifted.sites[0].line, 5);
});

test("result includes changed nodes plus unchanged endpoints of changed edges", () => {
  const { base, head } = sampleGraphs();
  const result = resultOf(base, head);
  assert.deepEqual(
    result.nodes.map((node) => `${node.status}:${node.id}`),
    ["added:src/api", "modified:src/core", "removed:src/old", "unchanged:src/web"],
  );
  assert.deepEqual(
    result.edges.map((item) => `${item.status}:${item.from}->${item.to}`),
    ["added:src/api->src/core", "modified:src/core->src/web", "removed:src/web->src/old"],
  );
  assert.deepEqual(result.summary.nodes, { added: 1, modified: 1, removed: 1, context: 1 });
  assert.deepEqual(result.summary.edges, { added: 1, modified: 1, removed: 1 });
  assert.doesNotThrow(() => validateResult(JSON.parse(JSON.stringify(result))));
});

test("unchanged graphs produce no nodes, no edges, and a no-changes diagnostic", () => {
  const graph = { components: [{ id: "src/a", files: filesOf({ "src/a/x.ts": "a1" }) }], edges: [] };
  const result = resultOf(graph, graph);
  assert.deepEqual(result.nodes, []);
  assert.deepEqual(result.edges, []);
  assert.ok(result.diagnostics.some((diagnostic) => diagnostic.code === "no-structural-changes"));
});

test("a line-only import move does not mark an edge modified", () => {
  const base = {
    components: [
      { id: "src/a", files: filesOf({ "src/a/x.ts": "a1" }) },
      { id: "src/b", files: filesOf({ "src/b/y.ts": "b1" }) },
    ],
    edges: [edge("src/a", "src/b", [site("src/a/x.ts", 1, "../b/y")])],
  };
  const head = {
    components: base.components,
    edges: [edge("src/a", "src/b", [site("src/a/x.ts", 9, "../b/y")])],
  };
  const diff = diffGraphs(base, head);
  assert.equal(diff.edges.modified.length, 0);
  assert.equal(diff.edges.unchanged.length, 1);
});

test("validation rejects malformed result contracts", () => {
  const { base, head } = sampleGraphs();
  const valid = resultOf(base, head);
  const clone = () => JSON.parse(JSON.stringify(valid)) as Record<string, any>;

  const impossibleAdded = clone();
  impossibleAdded.nodes[0].baseFiles = [];
  assert.throws(() => validateResult(impossibleAdded), /cannot carry base files/);

  const missingEndpoint = clone();
  missingEndpoint.nodes = missingEndpoint.nodes.filter((node: { id: string }) => node.id !== "src/web");
  assert.throws(() => validateResult(missingEndpoint), /missing node src\/web/);

  const wrongSummary = clone();
  wrongSummary.summary.nodes.added = 99;
  assert.throws(() => validateResult(wrongSummary), /counts do not match/);

  const emptyModifiedEdge = clone();
  emptyModifiedEdge.edges[1].addedSites = [];
  emptyModifiedEdge.edges[1].removedSites = [];
  assert.throws(() => validateResult(emptyModifiedEdge), /must list an added or removed site/);

  const duplicate = clone();
  duplicate.nodes.push(JSON.parse(JSON.stringify(duplicate.nodes[0])));
  assert.throws(() => validateResult(duplicate), /duplicate node id/);

  const selfEdge = clone();
  selfEdge.edges[0].to = "src/api";
  assert.throws(() => validateResult(selfEdge), /self edges are not drawn/);
});
