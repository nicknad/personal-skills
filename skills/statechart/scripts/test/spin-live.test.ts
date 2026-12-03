import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { discoverSpin } from "../adapters/spin/discover.ts";
import { orchestrate } from "../verify/orchestrate.ts";
import { serializeEvidence } from "../evidence/validate.ts";
import { exitCodeOf } from "../evidence/types.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const corpus = path.join(here, "spin-corpus");

// Real model checking needs the toolchain; without it the suite says so
// instead of pretending the engine ran.
const ready = await discoverSpin({
  probe: (file, args) =>
    import("node:child_process").then((child) => {
      const { execFile } = child;
      return new Promise((resolve) => {
        execFile(
          file,
          args,
          { encoding: "utf8", windowsHide: true },
          (error: Error | null, stdout: string, stderr: string) =>
            resolve({
              status: error ? null : 0,
              signal: null,
              stdout,
              stderr,
              error: typeof (error as { code?: unknown })?.code === "string" ? error : undefined,
            }),
        );
      });
    }),
}).then((discovery) => discovery.ready);

for (const name of fs.existsSync(corpus) ? fs.readdirSync(corpus) : []) {
  test(`spin model checks the recorded ${name} case`, { skip: !ready && "spin and a C compiler are not on PATH" }, async () => {
    const expected = fs.readFileSync(path.join(corpus, name, "expected-status.txt"), "utf8").trim();
    const work = fs.mkdtempSync(path.join(os.tmpdir(), "statechart-spin-live-"));
    try {
      const result = await orchestrate({
        options: { engine: "spin", model: path.join(corpus, name, "model.pml") },
        artifactRoot: path.join(work, "draft"),
        workRoot: work,
        orchestrationLog: path.join(work, "draft", "logs", "orchestration.log"),
      });
      const evidence = result.engines[0].evidence;
      assert.equal(
        evidence.status,
        expected === "verified" ? "verified" : expected === "counterexample found" ? "counterexample-found" : "inconclusive",
      );
      assert.equal(exitCodeOf(result.overall), expected === "verified" ? 0 : expected === "counterexample found" ? 1 : 3);
      // The serialized evidence must validate after a real run.
      serializeEvidence(result);
      if (expected === "counterexample found") {
        const artifacts = result.engines[0].artifacts;
        assert.ok(artifacts.includes("counterexample.trail"), "the raw trail is preserved");
        assert.ok(artifacts.includes("verifier-output.txt"), "the verifier output is preserved");
      }
    } finally {
      fs.rmSync(work, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
}
