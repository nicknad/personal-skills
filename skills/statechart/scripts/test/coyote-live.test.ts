import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { discoverCoyote } from "../adapters/coyote/discover.ts";
import { orchestrate } from "../verify/orchestrate.ts";
import { serializeEvidence } from "../evidence/validate.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const example = path.join(here, "..", "..", "example", "cache-db-race");
const csproj = path.join(example, "dotnet", "CacheDbRace.CoyoteTests", "CacheDbRace.CoyoteTests.csproj");

// Real systematic testing needs the .NET SDK and the coyote tool; without
// them the suite says so instead of pretending the engine ran.
const probe = (file: string, args: string[]) =>
  import("node:child_process").then((child) => {
    const { execFile } = child;
    return new Promise((resolve) => {
      execFile(
        file,
        args,
        {
          encoding: "utf8",
          windowsHide: true,
          // The coyote host is built for one .NET major; allow the newer
          // runtimes, exactly as the adapter does when it runs the engine.
          env: { ...process.env, DOTNET_ROLL_FORWARD: process.env.DOTNET_ROLL_FORWARD ?? "Major" },
        },
        (error: (Error & { code?: unknown }) | null, stdout: string, stderr: string) => {
          const code = error?.code;
          resolve({
            status: typeof code === "number" ? code : error ? null : 0,
            signal: null,
            stdout,
            stderr,
            error: typeof code === "string" ? error : undefined,
          });
        },
      );
    });
  });
const ready = await discoverCoyote({ probe }).then(
  (discovery) => discovery.ready && fs.existsSync(csproj),
);

const runExample = async (method: string, iterations: number) => {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-coyote-live-"));
  try {
    const result = await orchestrate({
      options: { engine: "coyote", project: csproj, test: method, iterations },
      artifactRoot: path.join(work, "draft"),
      workRoot: work,
      orchestrationLog: path.join(work, "draft", "logs", "orchestration.log"),
    });
    // The serialized evidence of a real run must validate.
    serializeEvidence(result);
    return result;
  } finally {
    fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
};

test(
  "coyote finds the deliberately injected concurrency bug in the example",
  { skip: !ready && "the .NET SDK and the coyote tool are not available" },
  async () => {
    const result = await runExample("FaultyPublishesUncommittedEntry", 100);
    assert.equal(result.overall, "counterexample-found");
    const artifacts = result.engines[0].artifacts;
    assert.ok(artifacts.includes("trace.json"), "the deterministic schedule is preserved");
    assert.ok(artifacts.includes("reproduction-info.json"), "the reproduction info is preserved");
  },
);

test(
  "coyote verifies the corrected worker within its iteration budget",
  { skip: !ready && "the .NET SDK and the coyote tool are not available" },
  async () => {
    const result = await runExample("SerializedSatisfiesAllProperties", 100);
    assert.equal(result.overall, "verified");
    const evidence = result.engines[0].evidence;
    assert.equal(evidence.assumptions.length > 0, true, "the budget is stated as an assumption");
  },
);

test(
  "the naive fix still regresses the cache under coyote",
  { skip: !ready && "the .NET SDK and the coyote tool are not available" },
  async () => {
    const result = await runExample("CommitFirstRegressesCacheVersion", 100);
    assert.equal(result.overall, "counterexample-found");
  },
);
