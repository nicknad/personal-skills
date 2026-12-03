// Toolchain inspection for statechart doctor.
//
// Doctor only reports; it never installs anything and never runs an engine.

import fs from "node:fs";
import path from "node:path";
import { type ChildResult } from "../adapters/contract.ts";
import { discoverCoyote } from "../adapters/coyote/discover.ts";
import { discoverSpin } from "../adapters/spin/discover.ts";

export type Probe = (file: string, args: string[]) => Promise<ChildResult>;

export type EngineReport = {
  engine: "coyote" | "spin" | "tla" | "lean";
  ready: boolean;
  lines: string[];
};

const readyText = (ready: boolean): string => (ready ? "ready" : "NOT READY");

const reportCoyote = async (probe: Probe): Promise<EngineReport> => {
  const discovery = await discoverCoyote({ probe });
  const lines = [`Coyote: ${readyText(discovery.ready)}`];
  if (discovery.toolchain) {
    lines.push(`  coyote tool: ${discovery.toolchain.coyote} (${discovery.toolchain.coyoteVersion})`);
    lines.push(`  .NET SDK: ${discovery.toolchain.dotnet} (${discovery.toolchain.dotnetSdks.join(", ") || "none"})`);
  }
  for (const missing of discovery.missing) lines.push(`  missing: ${missing}`);
  lines.push("  profile: needs the .NET SDK (8 or later) and the coyote CLI; NuGet access on first build.");
  return { engine: "coyote", ready: discovery.ready, lines };
};

const reportSpin = async (probe: Probe): Promise<EngineReport> => {
  const discovery = await discoverSpin({ probe });
  const lines = [`Spin: ${readyText(discovery.ready)}`];
  if (discovery.toolchain) {
    lines.push(`  spin: ${discovery.toolchain.spin} (${discovery.toolchain.spinVersion})`);
    lines.push(`  C compiler: ${discovery.toolchain.cc} (${discovery.toolchain.ccVersion})`);
  }
  for (const missing of discovery.missing) lines.push(`  missing: ${missing}`);
  lines.push("  profile: needs spin and a C compiler on PATH; no Java, no .NET.");
  return { engine: "spin", ready: discovery.ready, lines };
};

const reportTla = async (probe: Probe): Promise<EngineReport> => {
  const lines: string[] = [];
  let ready = false;
  const { TLA2TOOLS, JAVA } = process.env;
  if (TLA2TOOLS && fs.existsSync(TLA2TOOLS)) {
    lines.push(`  tla2tools.jar: ${TLA2TOOLS}`);
    const java = JAVA ?? "java";
    const javaProbe = await probe(java, ["-version"]);
    if (javaProbe.error || javaProbe.status === null) {
      lines.push(`  missing: the java binary ${JSON.stringify(java)} could not run.`);
    } else {
      lines.push(`  java: ${java}`);
      ready = true;
    }
  } else {
    const mise = await probe("mise", ["--version"]);
    lines.push(
      TLA2TOOLS
        ? `  missing: TLA2TOOLS points at ${TLA2TOOLS}, which does not exist.`
        : "  TLA2TOOLS is not set, so the skill would install tla2tools 1.7.4 and Java through mise on first use.",
    );
    if (mise.error) {
      lines.push("  missing: mise is not on PATH and no TLA2TOOLS is set, so TLC cannot be found.");
    } else {
      lines.push("  mise: present, so the first TLA+ run can install TLC and Java (needs the network).");
      ready = true;
    }
  }
  lines.push("  profile: optional. The default profile needs no Java; only --engine tla and the legacy TLA+ command do.");
  return { engine: "tla", ready, lines: [`TLA+ / TLC: ${readyText(ready)}`, ...lines] };
};

const reportLean = async (probe: Probe): Promise<EngineReport> => {
  const lines: string[] = [];
  let ready = false;
  const supported = "v4.34.1";
  if (process.env.LEAN_SYSROOT) {
    const lean = path.join(process.env.LEAN_SYSROOT, "bin", process.platform === "win32" ? "lean.exe" : "lean");
    if (fs.existsSync(lean)) {
      const version = await probe(lean, ["--version"]);
      const found = /version\s+(\d+\.\d+\.\d+)/.exec(version.stdout)?.[1];
      const ok = found === supported.slice(1);
      lines.push(`  LEAN_SYSROOT: ${process.env.LEAN_SYSROOT} (lean ${found ?? "unknown"}, want ${supported})`);
      ready = ok;
      if (!ok) lines.push(`  missing: lean is ${found ?? "unknown"}, but the skill pins ${supported}.`);
    } else {
      lines.push(`  missing: LEAN_SYSROOT=${process.env.LEAN_SYSROOT} has no bin/lean.`);
    }
  } else {
    const version = await probe("lean", ["--version"]);
    if (!version.error && version.status !== null) {
      const found = /version\s+(\d+\.\d+\.\d+)/.exec(version.stdout)?.[1];
      const ok = found === supported.slice(1);
      lines.push(`  lean on PATH: ${found ?? "unknown"} (want ${supported})`);
      ready = ok;
      if (!ok) lines.push(`  missing: lean on PATH is not the pinned ${supported}.`);
    } else {
      lines.push("  missing: no LEAN_SYSROOT and no lean on PATH. Install elan or set LEAN_SYSROOT to a v4.34.1 toolchain.");
    }
  }
  lines.push("  profile: optional. Only the legacy Lean command and doctor lean use it.");
  return { engine: "lean", ready, lines: [`Lean 4: ${readyText(ready)}`, ...lines] };
};

const ALL = ["coyote", "spin", "tla", "lean"] as const;

/** Run doctor for one engine or all of them, and print the report. */
export const runDoctor = async (engine: string | undefined, probe: Probe): Promise<string> => {
  const wanted = engine === undefined ? [...ALL] : [engine as (typeof ALL)[number]];
  const sections: EngineReport[] = [];
  for (const name of wanted) {
    if (name === "coyote") sections.push(await reportCoyote(probe));
    else if (name === "spin") sections.push(await reportSpin(probe));
    else if (name === "tla") sections.push(await reportTla(probe));
    else sections.push(await reportLean(probe));
  }
  const lines: string[] = ["statechart doctor", ""];
  for (const section of sections) {
    lines.push(...section.lines);
    lines.push("");
  }
  lines.push(
    "The base profile needs only Node. Each engine above is optional: a verify run fails clearly when its toolchain is missing.",
  );
  return lines.join("\n");
};
