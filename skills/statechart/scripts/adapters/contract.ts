// The adapter contract every engine implements.
//
// An adapter owns its toolchain discovery, its engine-specific invocation,
// and the conversion of raw output into normalized evidence. The orchestrator
// owns process lifecycle, timeouts, staging, and publication: it hands the
// adapter a bounded runner, and the adapter never spawns a process itself.

import type { EngineEvidence, EngineKind, ToolchainProvenance } from "../evidence/types.ts";

export type ChildResult = {
  status: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  error: Error | undefined;
};

export type RunInput = {
  /** The engine arguments, already validated by the CLI layer. */
  args: Record<string, unknown>;
  /** Absolute directory the adapter may fill with raw artifacts. */
  artifactDir: string;
  /** Absolute directory for scratch work that never reaches the output. */
  workDir: string;
  /** Kill the process tree and fail the engine when the budget expires. */
  run: (file: string, args: string[], options?: RunOptions) => Promise<ChildResult>;
  /** Write a line to the orchestration log. */
  log: (line: string) => void;
};

export type RunOptions = {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  /** File the child's combined output is also written to, when set. */
  outputFile?: string;
};

export type DiscoveryInput = {
  /** Run a probe command without executing the engine. */
  probe: (file: string, args: string[], options?: { env?: NodeJS.ProcessEnv }) => Promise<ChildResult>;
};

export type Discovery = {
  ready: boolean;
  /** What is missing, in the operator's words, when not ready. */
  missing: string[];
  provenance: ToolchainProvenance;
};

export type EngineRun = {
  evidence: EngineEvidence;
  provenance: ToolchainProvenance;
  /** Raw artifacts written under artifactDir, relative to the output folder. */
  artifacts: string[];
};

export type EngineAdapter = {
  kind: EngineKind;
  discover: (input: DiscoveryInput) => Promise<Discovery>;
  run: (input: RunInput) => Promise<EngineRun>;
};

/** An adapter-level failure that is the invocation's fault, not the tool's. */
export class ConfigurationError extends Error {
  readonly engine: EngineKind;

  constructor(engine: EngineKind, message: string) {
    super(message);
    this.engine = engine;
  }
}

/** An adapter-level failure that is the toolchain's fault. */
export class ToolError extends Error {
  readonly engine: EngineKind;

  constructor(engine: EngineKind, message: string) {
    super(message);
    this.engine = engine;
  }
}
