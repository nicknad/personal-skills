// Evidence writing: serialize the validated result and manifest deterministically.

import { createHash } from "node:crypto";
import fs from "node:fs";
import { FORMAT_VERSION, validateResult, type ArchitectureDiffResult } from "./model.ts";

export const sha256Of = (bytes: Uint8Array): string =>
  createHash("sha256").update(bytes).digest("hex");

export const hashFile = (filePath: string): string => sha256Of(fs.readFileSync(filePath));

export const serializeResult = (result: ArchitectureDiffResult): string =>
  `${JSON.stringify(validateResult(result), null, 2)}\n`;

export interface ManifestArtifact {
  path: string;
  sha256: string;
}

export interface ArchitectureDiffManifest {
  formatVersion: typeof FORMAT_VERSION;
  tool: "architecture-diff";
  base: ArchitectureDiffResult["base"];
  head: ArchitectureDiffResult["head"];
  configuration: ArchitectureDiffResult["configuration"];
  artifacts: ManifestArtifact[];
}

export const buildManifest = (
  result: ArchitectureDiffResult,
  artifactFiles: string[],
  readHash: (file: string) => string = hashFile,
): ArchitectureDiffManifest => ({
  formatVersion: FORMAT_VERSION,
  tool: "architecture-diff",
  base: result.base,
  head: result.head,
  configuration: result.configuration,
  artifacts: [...new Set(artifactFiles)]
    .sort()
    .map((file) => ({ path: file, sha256: readHash(file) })),
});

export const serializeManifest = (manifest: ArchitectureDiffManifest): string =>
  `${JSON.stringify(manifest, null, 2)}\n`;
