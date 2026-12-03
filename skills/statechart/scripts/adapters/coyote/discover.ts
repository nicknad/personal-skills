// Toolchain discovery for the Coyote engine: the .NET SDK and the coyote CLI.

import type { ChildResult, Discovery, DiscoveryInput } from "../contract.ts";

export type CoyoteToolchain = {
  dotnet: string;
  dotnetSdks: string[];
  coyote: string;
  coyoteVersion: string;
};

const COYOTE_VERSION = /(\d+\.\d+\.\d+(?:\+[0-9a-f]+)?)/;

/** Locate the .NET SDK and the coyote command-line tool. */
export const discoverCoyote = async (input: DiscoveryInput): Promise<Discovery & { toolchain?: CoyoteToolchain }> => {
  const missing: string[] = [];
  const dotnet = process.env.DOTNET ?? "dotnet";
  const sdkProbe = await input.probe(dotnet, ["--list-sdks"]);
  if (sdkProbe.error || sdkProbe.status !== 0) {
    missing.push(
      "the .NET SDK (dotnet) is not reachable. Coyote needs an SDK of version 8 or later to build the test project.",
    );
  }
  const sdks = sdkProbe.stdout
    .split(/\r?\n/)
    .map((line) => /^\s*(\d+\.\d+\.\d+)/.exec(line)?.[1])
    .filter((v): v is string => typeof v === "string");
  if (sdks.length && !sdks.some((v) => Number(v.split(".")[0]) >= 8)) {
    missing.push(
      `the .NET SDK found is ${sdks[0]}, but Coyote needs version 8 or later for a net8.0 harness.`,
    );
  }

  const coyoteNames = process.platform === "win32" ? ["coyote", "coyote.exe"] : ["coyote"];
  let coyote: { executable: string; version: string } | undefined;
  for (const name of coyoteNames) {
    const probe = await input.probe(name, ["--version"], { env: coyoteChildEnv(process.env) });
    // The --version flag prints the version and still exits nonzero, and a
    // .NET host that cannot start also exits nonzero after printing its own
    // version-shaped error, so the text decides.
    if (probe.error) continue;
    const text = `${probe.stdout}${probe.stderr}`;
    if (/You must install or update \.NET/.test(text)) continue;
    const match = COYOTE_VERSION.exec(text);
    if (match) {
      coyote = { executable: process.env.COYOTE ?? name, version: match[1] };
      break;
    }
  }
  if (!coyote) {
    missing.push(
      "the coyote tool is not on PATH and COYOTE is not set. Install it once with: dotnet tool install --tool-path <dir> Microsoft.Coyote.CLI, then set COYOTE to <dir>/coyote.",
    );
  }

  return {
    ready: Boolean(coyote && !missing.length),
    missing,
    toolchain:
      coyote && !missing.length
        ? {
            dotnet,
            dotnetSdks: sdks,
            coyote: coyote.executable,
            coyoteVersion: coyote.version,
          }
        : undefined,
    provenance: {
      executable: coyote?.executable,
      version: coyote?.version,
      source: coyote ? (process.env.COYOTE ? "COYOTE" : "PATH") : undefined,
    },
  };
};

/** Coyote's host is built for one .NET major; allow the newer runtimes. */
export const coyoteChildEnv = (base: NodeJS.ProcessEnv): NodeJS.ProcessEnv => ({
  ...base,
  DOTNET_ROLL_FORWARD: base.DOTNET_ROLL_FORWARD ?? "Major",
});
