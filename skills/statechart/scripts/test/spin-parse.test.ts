import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseClaims, parsePanOutput, parseTrailReplay, parseReplayViolation } from "../adapters/spin/parse.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const corpus = path.join(here, "spin-corpus");
const read = (file: string) => fs.readFileSync(file, "utf8");

/** The verifier output the verify command recorded for a corpus case. */
const verifierOf = (name: string): string => {
  const file = path.join(corpus, name, "verifier-output.txt");
  const text = read(file);
  // The recorded file holds the generation log followed by each pass, each
  // introduced by a plain title line; the passes are what pan printed.
  const passes = text.split(/^(?=(?:safety|acceptance): )/m).slice(1);
  return passes.join("");
};

test("pan output with no violation parses as a complete clean pass", () => {
  const result = parsePanOutput(
    [
      "Full statespace search for:",
      "	never claim         	- (none specified)",
      "	assertion violations	+",
      "	invalid end states	+",
      "",
      "State-vector 36 byte, depth reached 47, errors: 0",
      "        6 states, stored",
      "        0 states, matched",
      "        6 transitions (= stored+matched)",
      "hash conflicts:         0 (resolved)",
      "pan: elapsed time 0.020 seconds",
    ].join("\n"),
  );
  assert.equal(result.violations.length, 0);
  assert.equal(result.errors, 0);
  assert.equal(result.statesStored, 6);
  assert.equal(result.transitions, 6);
  assert.equal(result.depthReached, 47);
  assert.equal(result.stateVectorBytes, 36);
  assert.equal(result.truncated, false);
  assert.equal(result.depthExceeded, false);
});

test("an assertion violation is read from the output, never from the exit code", () => {
  const result = parsePanOutput(
    [
      "pan:1: assertion violated ((committed_v1>0)&&(committed_value_v1==2)) (at depth 4)",
      "pan: wrote cache-db-race.pml.trail",
      "",
      "Warning: Search not completed",
      "State-vector 40 byte, depth reached 4, errors: 1",
      "pan: elapsed time 0 seconds",
    ].join("\n"),
  );
  assert.equal(result.violations.length, 1);
  assert.equal(result.violations[0].kind, "assertion");
  assert.equal(result.violations[0].depth, 4);
  assert.equal(result.errors, 1);
  assert.equal(result.truncated, true);
  assert.equal(result.trailFile, "cache-db-race.pml.trail");
});

test("an invalid end state and an acceptance cycle keep their own kinds", () => {
  const deadlock = parsePanOutput("pan:1: invalid end state (at depth 1)");
  assert.equal(deadlock.violations[0].kind, "invalid-end-state");
  assert.equal(deadlock.violations[0].depth, 1);
  const ltl = parsePanOutput("pan:1: acceptance cycle (at depth 48)");
  assert.equal(ltl.violations[0].kind, "acceptance-cycle");
  assert.equal(ltl.violations[0].depth, 48);
});

test("a depth-limited search reports itself as incomplete, not clean", () => {
  const result = parsePanOutput(
    [
      "error: max search depth too small",
      "State-vector 36 byte, depth reached 4, errors: 0",
      "pan: elapsed time 0.001 seconds",
    ].join("\n"),
  );
  assert.equal(result.violations.length, 0);
  assert.equal(result.depthExceeded, true);
  assert.equal(result.errors, 0);
});

test("an out-of-memory verifier reports itself as incomplete", () => {
  const result = parsePanOutput("pan: out of memory\nState-vector 40 byte, depth reached 9, errors: 0");
  assert.equal(result.outOfMemory, true);
  assert.equal(result.violations.length, 0);
});

test("the @SC_EVENT convention numbers replayed events in execution order", () => {
  const events = parseTrailReplay(
    [
      "@SC_EVENT|worker-a|read_database|db_version=0",
      "@SC_EVENT|worker-b|read_database|db_version=0",
      "pan:1: assertion violated (x!=2) (at depth 4)",
      "@SC_EVENT|worker-b|publish_cache|cache_version=1,cache_value=2",
    ].join("\n"),
  );
  assert.equal(events.length, 3);
  assert.deepEqual(
    events.map((event) => [event.sequence, event.actor, event.action]),
    [
      [0, "worker-a", "read_database"],
      [1, "worker-b", "read_database"],
      [2, "worker-b", "publish_cache"],
    ],
  );
  assert.deepEqual(events[2].values, { cache_version: "1", cache_value: "2" });
});

test("a replayed violation restates itself with its depth", () => {
  const violation = parseReplayViolation(
    "pan:1: assertion violated ((committed_v1>0)&&(committed_value_v1==2)) (at depth 5)\n",
  );
  assert.equal(violation?.kind, "assertion");
  assert.equal(violation?.depth, 5);
});

test("spin reports the inline ltl claims it embedded", () => {
  assert.deepEqual(
    parseClaims("  the model contains 2 never claims: EventuallyBothCritical, NeverBothCritical\n"),
    ["EventuallyBothCritical", "NeverBothCritical"],
  );
  assert.deepEqual(parseClaims("no claims here"), []);
});

for (const name of fs.readdirSync(corpus)) {
  test(`the recorded ${name} corpus output parses back to its recorded verdict`, () => {
    const expected = read(path.join(corpus, name, "expected-status.txt")).trim();
    const passes = verifierOf(name);
    const combined = parsePanOutput(passes);
    const hasViolation = combined.violations.length > 0;
    const inconclusive =
      (combined.truncated && !hasViolation) || combined.depthExceeded || combined.outOfMemory;
    const status = hasViolation ? "counterexample found" : inconclusive ? "inconclusive" : "verified";
    assert.equal(status, expected);
    if (expected === "counterexample found")
      assert.ok(fs.existsSync(path.join(corpus, name, "counterexample.trail")), "trail preserved");
  });

  if (fs.existsSync(path.join(corpus, name, "counterexample.txt"))) {
    test(`the recorded ${name} counterexample replays the events the model printed`, () => {
      const events = parseTrailReplay(read(path.join(corpus, name, "counterexample.txt")));
      // sync-deadlock stops after the two markers that fired before the
      // processes blocked; every other case keeps its full event list.
      if (name === "sync-deadlock") assert.equal(events.length, 2);
      else assert.ok(events.length > 0, "the replay produced events");
      for (const [index, event] of events.entries())
        assert.equal(event.sequence, index, "events are numbered in replay order");
    });
  }
}
