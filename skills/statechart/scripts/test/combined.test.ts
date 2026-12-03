import assert from "node:assert/strict";
import { test } from "node:test";
import { comparisonsOf } from "../verify/orchestrate.ts";
import type { EngineResult } from "../evidence/types.ts";

const engineOf = (
  engine: "coyote" | "spin",
  status: "verified" | "counterexample-found" | "inconclusive" | "tool-error" | "configuration-error",
): EngineResult => ({
  evidence: {
    engine,
    status,
    assumptions: [],
    limitations: [],
    properties: [],
    diagnostics: [],
  },
  provenance: {},
  artifacts: [],
});

test("two clean engines agree", () => {
  const comparisons = comparisonsOf([engineOf("coyote", "verified"), engineOf("spin", "verified")]);
  assert.equal(comparisons?.length, 1);
  assert.equal(comparisons?.[0].agree, true);
  assert.match(comparisons?.[0].description ?? "", /agree/);
  assert.equal(comparisons?.[0].note, undefined);
});

test("a counterexample against a clean engine is flagged as a disagreement", () => {
  const comparisons = comparisonsOf([
    engineOf("coyote", "counterexample-found"),
    engineOf("spin", "verified"),
  ]);
  assert.equal(comparisons?.[0].agree, false);
  assert.match(comparisons?.[0].description ?? "", /disagree/);
  assert.match(comparisons?.[0].note ?? "", /abstraction omits/);
});

test("engines that did not finish are not compared", () => {
  assert.equal(
    comparisonsOf([engineOf("coyote", "tool-error"), engineOf("spin", "verified")]),
    undefined,
  );
  assert.equal(
    comparisonsOf([engineOf("coyote", "inconclusive"), engineOf("spin", "inconclusive")]),
    undefined,
  );
  assert.equal(comparisonsOf([engineOf("spin", "verified")]), undefined);
});

test("both engines failing is agreement about the failure, not a clean pass", () => {
  const comparisons = comparisonsOf([
    engineOf("coyote", "counterexample-found"),
    engineOf("spin", "counterexample-found"),
  ]);
  assert.equal(comparisons?.[0].agree, true);
  assert.deepEqual(
    comparisons?.[0].perEngine.map((entry) => entry.status),
    ["violated", "violated"],
  );
});
