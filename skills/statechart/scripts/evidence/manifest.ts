// Run metadata: hashing inputs, issuing run ids, and reading back artifacts.

import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import type { InputArtifact, RunManifest } from "./types.ts";

export const sha256Of = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

export const hashFile = (path: string): string => sha256Of(fs.readFileSync(path));

export const artifactOf = (path: string, kind: string): InputArtifact => ({
  path,
  sha256: hashFile(path),
  kind,
});

export const newRunId = (): string => randomUUID();

export const newManifest = (input: {
  engines: RunManifest["engines"];
  inputs: InputArtifact[];
  configuration: Record<string, unknown>;
}): RunManifest => ({
  formatVersion: 1,
  runId: newRunId(),
  startedAt: new Date().toISOString(),
  engines: input.engines,
  inputs: input.inputs,
  configuration: input.configuration,
});

export const completeManifest = (manifest: RunManifest): RunManifest => ({
  ...manifest,
  completedAt: new Date().toISOString(),
});
