import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { artifactOf, newManifest } from "../evidence/manifest.ts";
import { validateEvidence, serializeEvidence } from "../evidence/validate.ts";
import {
  type CombinedResult,
  type EngineResult,
  combineStatuses,
  exitCodeOf,
} from "../evidence/types.ts";

const work = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-evidence-"));
const input = path.join(work, "model.pml");
fs.writeFileSync(input, "init { skip }\n");

const engine = (status: CombinedResult["overall"], engine: "coyote" | "spin" | "tla"): EngineResult => ({
  evidence: {
    engine,
    status,
    assumptions: [],
    limitations: [],
    properties: [
      {
        id: `${engine}-assertions`,
        description: "No assertion fails.",
        status: status === "counterexample-found" ? "violated" : "passed",
      },
    ],
    diagnostics: [],
  },
  provenance: { executable: "spin", version: "6.5.3", source: "PATH" },
  artifacts: ["model.pml"],
});

const run = (engines: EngineResult[], overall: CombinedResult["overall"]): CombinedResult => ({
  manifest: {
    ...newManifest({
      engines: engines.map((result) => result.evidence.engine),
      inputs: [artifactOf(input, "promela")],
      configuration: { engine: "spin" },
    }),
    completedAt: new Date().toISOString(),
  },
  engines,
  overall,
});

test("a valid combined result serializes and parses back with the same verdict", () => {
  const result = run([engine("counterexample-found", "spin")], "counterexample-found");
  const text = serializeEvidence(result);
  const parsed = validateEvidence(JSON.parse(text));
  assert.equal(parsed.overall, "counterexample-found");
  assert.equal(parsed.engines[0].evidence.engine, "spin");
  assert.equal(parsed.manifest.inputs[0].sha256.length, 64);
});

test("validation rejects a wrong format version", () => {
  const result = run([engine("verified", "spin")], "verified");
  const broken = JSON.parse(serializeEvidence(result));
  broken.manifest.formatVersion = 2;
  assert.throws(() => validateEvidence(broken), /formatVersion/);
});

test("validation rejects unknown enum values and malformed fields", () => {
  const result = run([engine("verified", "spin")], "verified");
  const badStatus = JSON.parse(serializeEvidence(result));
  badStatus.overall = "fine";
  assert.throws(() => validateEvidence(badStatus), /overall/);
  const badProperty = JSON.parse(serializeEvidence(result));
  badProperty.engines[0].evidence.properties[0].status = "green";
  assert.throws(() => validateEvidence(badProperty), /properties\[0\]\.status/);
  const badTrace = JSON.parse(serializeEvidence(run([engine("verified", "spin")], "verified")));
  badTrace.engines[0].evidence.traces = [{ id: "t", propertyId: "p", events: [{ sequence: 0 }] }];
  assert.throws(() => validateEvidence(badTrace), /events\[0\]\.actor/);
  const badHash = JSON.parse(serializeEvidence(result));
  badHash.manifest.inputs[0].sha256 = "nothex";
  assert.throws(() => validateEvidence(badHash), /sha256/);
});

test("unavailable data stays absent instead of becoming empty data", () => {
  const result = run([engine("verified", "spin")], "verified");
  const evidence = validateEvidence(JSON.parse(serializeEvidence(result))).engines[0].evidence;
  assert.equal(evidence.states, undefined);
  assert.equal(evidence.transitions, undefined);
  assert.equal(evidence.traces, undefined);
  assert.equal(evidence.statistics, undefined);
});

test("a comparison needs both engines and an agreement flag", () => {
  const result = run([engine("verified", "coyote"), engine("verified", "spin")], "verified");
  result.comparisons = [
    {
      propertyId: "overall-verdict",
      description: "agree",
      perEngine: [
        { engine: "coyote", status: "passed" },
        { engine: "spin", status: "passed" },
      ],
      agree: true,
    },
  ];
  const parsed = validateEvidence(JSON.parse(serializeEvidence(result)));
  assert.equal(parsed.comparisons?.[0].agree, true);
  const lonely = { ...result.comparisons[0], perEngine: [result.comparisons[0].perEngine[0]] };
  assert.throws(() => validateEvidence({ ...result, comparisons: [lonely] }), /perEngine/);
});

test("the combined verdict follows the priority rules", () => {
  assert.equal(combineStatuses(["verified", "verified"]), "verified");
  assert.equal(combineStatuses(["verified", "counterexample-found"]), "counterexample-found");
  assert.equal(combineStatuses(["verified", "inconclusive"]), "inconclusive");
  assert.equal(combineStatuses(["inconclusive", "tool-error"]), "tool-error");
  assert.equal(combineStatuses(["tool-error", "configuration-error"]), "configuration-error");
  assert.equal(combineStatuses([]), "inconclusive");
  // A violation outranks every other status.
  assert.equal(combineStatuses(["counterexample-found", "configuration-error"]), "counterexample-found");
});

test("the verdict maps onto the documented exit codes", () => {
  assert.equal(exitCodeOf("verified"), 0);
  assert.equal(exitCodeOf("counterexample-found"), 1);
  assert.equal(exitCodeOf("tool-error"), 2);
  assert.equal(exitCodeOf("configuration-error"), 2);
  assert.equal(exitCodeOf("inconclusive"), 3);
});

test("an incomplete check never yields a verified combined verdict", () => {
  const result = run([engine("inconclusive", "spin"), engine("verified", "coyote")], "inconclusive");
  assert.equal(result.overall, "inconclusive");
  assert.notEqual(combineStatuses(["inconclusive", "verified"]), "verified");
});

test("engine evidence hashes the inputs it was given", () => {
  const result = run([engine("verified", "spin")], "verified");
  const bytes = fs.readFileSync(input);
  const digest = validateEvidence(JSON.parse(serializeEvidence(result))).manifest.inputs[0].sha256;
  assert.equal(digest, createHash("sha256").update(bytes).digest("hex"));
});
