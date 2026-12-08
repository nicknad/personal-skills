import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const FILES = [
  "build-lifecycle.mjs",
  "ticket-lifecycle.json",
  "labels.json",
  "enrichment.json",
  "language-data.json",
  "group-keywords.json",
  "lifecycle-template.html",
];

const fixture = () => {
  const dir = mkdtempSync(path.join(tmpdir(), "statechart-lifecycle-"));
  for (const file of FILES) cpSync(path.join(here, file), path.join(dir, file));
  return dir;
};

const run = (dir) =>
  spawnSync(process.execPath, ["build-lifecycle.mjs"], { cwd: dir, encoding: "utf8" });

const editSpec = (dir, mutate) => {
  const file = path.join(dir, "ticket-lifecycle.json");
  const spec = JSON.parse(readFileSync(file, "utf8"));
  mutate(spec);
  writeFileSync(file, JSON.stringify(spec, null, 2));
};

const rejects = (name, mutate, pattern) =>
  test(name, () => {
    const dir = fixture();
    try {
      editSpec(dir, mutate);
      const result = run(dir);
      assert.notEqual(result.status, 0, "the build should reject malformed lifecycle data");
      assert.match(result.stderr, pattern);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

test("builds the current lifecycle data", () => {
  const dir = fixture();
  try {
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(path.join(dir, "ticket-lifecycle.html"), "utf8"), /const DATA = /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("rebuilds byte-identically", () => {
  const dir = fixture();
  try {
    const first = run(dir);
    assert.equal(first.status, 0, first.stderr);
    const file = path.join(dir, "ticket-lifecycle.html");
    const once = readFileSync(file, "utf8");
    const second = run(dir);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(readFileSync(file, "utf8"), once);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("does not expand $& in embedded data", () => {
  const dir = fixture();
  try {
    editSpec(dir, (spec) => {
      spec.states[0].summary = "$&";
    });
    const result = run(dir);
    assert.equal(result.status, 0, result.stderr);
    assert.match(readFileSync(path.join(dir, "ticket-lifecycle.html"), "utf8"), /"summary":"\$&"/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

rejects("rejects a duplicate state id", (spec) => {
  spec.states.push({ ...spec.states[0] });
}, /Duplicate state id/);

rejects("rejects an unknown state kind", (spec) => {
  spec.states[0].kind = "final";
}, /unknown kind/);

rejects("rejects a branch with a missing parent", (spec) => {
  const branch = spec.states.find((state) => state.kind === "branch");
  branch.parent = "missing";
}, /missing parent/);

rejects("rejects a duplicate skill in one state", (spec) => {
  const state = spec.states.find((entry) => entry.skills.length > 1);
  state.skills.push(state.skills[0]);
}, /Duplicate skill/);

rejects("rejects a transition to a missing state", (spec) => {
  spec.transitions.push({ from: spec.states[0].id, to: "missing", label: "bad" });
}, /missing state/);
