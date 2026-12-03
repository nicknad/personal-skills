// Toolchain discovery for the Spin engine: the spin binary and a C compiler.
//
// Spin needs a C compiler for two reasons: it preprocesses the model with the
// compiler's preprocessor, and the generated pan verifier is compiled with it.

import type { ChildResult, Discovery, DiscoveryInput } from "../contract.ts";

export type SpinToolchain = {
  spin: string;
  cc: string;
  spinVersion: string;
  ccVersion: string;
};

const SPIN_VERSION = /Spin Version ([0-9.]+)/;
const CC_VERSION = /(\d+\.\d+\.\d+)/;

const firstLine = (text: string): string => {
  const end = text.indexOf("\n");
  return (end === -1 ? text : text.slice(0, end)).trim();
};

const onPath = async (name: string, probe: (file: string, args: string[]) => Promise<ChildResult>) => {
  const result = await probe(name, ["-V"]);
  if (result.error || result.status === null) return undefined;
  return result;
};

/** Locate spin and a C compiler; report what is missing in plain words. */
export const discoverSpin = async (input: DiscoveryInput): Promise<Discovery & { toolchain?: SpinToolchain }> => {
  const missing: string[] = [];
  const spinNames = process.platform === "win32" ? ["spin", "spin.exe"] : ["spin"];
  let spin: { executable: string; version: string } | undefined;
  for (const name of spinNames) {
    const probed = await onPath(name, input.probe);
    if (probed) {
      const match = SPIN_VERSION.exec(probed.stdout);
      spin = { executable: name, version: match ? match[1] : "unknown" };
      break;
    }
  }
  if (!spin && process.env.SPIN_HOME) {
    const candidate = `${process.env.SPIN_HOME}${process.env.SPIN_HOME.endsWith(pathSep()) ? "" : pathSep()}${
      process.platform === "win32" ? "spin.exe" : "spin"
    }`;
    const probed = await onPath(candidate, input.probe);
    if (probed) {
      const match = SPIN_VERSION.exec(probed.stdout);
      spin = { executable: candidate, version: match ? match[1] : "unknown" };
    }
  }
  if (!spin) {
    missing.push(
      "the Spin model checker (spin) is not on PATH and SPIN_HOME is not set. Download a binary from https://spinroot.com or build Spin from https://github.com/nimble-code/Spin.",
    );
  }

  const ccNames = [process.env.CC, process.platform === "win32" ? "gcc.exe" : "gcc", "clang", "cc"].filter(
    (name): name is string => typeof name === "string",
  );
  let cc: { executable: string; version: string } | undefined;
  for (const name of ccNames) {
    const result = await input.probe(name, ["--version"]);
    if (!result.error && result.status !== null && /gcc|clang|Free Software|Apple|tdm/i.test(result.stdout + result.stderr)) {
      const match = CC_VERSION.exec(result.stdout + result.stderr);
      cc = { executable: name, version: match ? match[1] : "unknown" };
      break;
    }
  }
  if (!cc) {
    missing.push(
      "no C compiler (gcc, clang, or cc, or the CC variable) is on PATH. Spin needs one to preprocess the model and to compile the pan verifier.",
    );
  }

  return {
    ready: Boolean(spin && cc),
    missing,
    toolchain:
      spin && cc
        ? { spin: spin.executable, cc: cc.executable, spinVersion: spin.version, ccVersion: cc.version }
        : undefined,
    provenance: {
      executable: spin?.executable,
      version: spin?.version,
      source: spin && cc ? (process.env.SPIN_HOME ? "SPIN_HOME and PATH" : "PATH") : undefined,
    },
  };
};

const pathSep = (): string => (process.platform === "win32" ? "\\" : "/");
