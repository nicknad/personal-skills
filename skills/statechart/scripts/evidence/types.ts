// Normalized evidence, format version 1.
//
// Every engine adapter converts its raw results into these types. The
// presentation layer reads only this model, never an engine's own output
// format. `unavailable` and `empty` are distinct: a missing field means the
// engine could not produce that data, an empty array means it looked and
// found nothing.

export const FORMAT_VERSION = 1 as const;

export type VerificationStatus =
  | "verified"
  | "counterexample-found"
  | "inconclusive"
  | "tool-error"
  | "configuration-error";

export type EngineKind = "coyote" | "spin" | "tla" | "lean";

export type PropertyStatus = "passed" | "violated" | "inconclusive" | "not-checked";

export type InputArtifact = {
  /** Path as the operator wrote it. */
  path: string;
  sha256: string;
  kind: string;
};

export type Diagnostic = {
  severity: "info" | "warning" | "error";
  message: string;
  code?: string;
};

export type SourceLocation = {
  file?: string;
  line?: number;
  method?: string;
};

export type TraceEvent = {
  sequence: number;
  /** The actor the step belongs to, in the operator's words. */
  actor: string;
  /** The action the step performs, in the operator's words. */
  action: string;
  from?: Record<string, unknown>;
  to?: Record<string, unknown>;
  resource?: string;
  sourceLocation?: SourceLocation;
};

export type CounterexampleTrace = {
  id: string;
  propertyId: string;
  description?: string;
  events: TraceEvent[];
};

export type PropertyEvidence = {
  id: string;
  description: string;
  status: PropertyStatus;
};

export type StateEvidence = {
  id: string;
  label?: string;
  variables?: Record<string, unknown>;
};

export type TransitionEvidence = {
  id: string;
  from: string;
  to: string;
  action?: string;
  actor?: string;
};

export type EngineEvidence = {
  engine: EngineKind;
  /** The tool version the engine reported, when the tool ran. */
  engineVersion?: string;
  status: VerificationStatus;

  assumptions: string[];
  limitations: string[];

  properties: PropertyEvidence[];
  /** Present only when the engine produced actual state records. */
  states?: StateEvidence[];
  /** Present only when the engine produced actual transition records. */
  transitions?: TransitionEvidence[];
  /** Present only when a counterexample was extracted. */
  traces?: CounterexampleTrace[];

  statistics?: Record<string, number>;
  diagnostics: Diagnostic[];
};

export type ToolchainProvenance = {
  /** The executable the engine selected, when it ran. */
  executable?: string;
  /** The executable's reported version, when it ran. */
  version?: string;
  /** How the toolchain was found: env, PATH, profile, or a local install. */
  source?: string;
};

export type EngineResult = {
  evidence: EngineEvidence;
  provenance: ToolchainProvenance;
  /** Raw artifacts the run preserved, relative to the output folder. */
  artifacts: string[];
};

export type RunManifest = {
  formatVersion: number;
  runId: string;
  startedAt: string;
  completedAt?: string;

  engines: EngineKind[];

  inputs: InputArtifact[];
  configuration: Record<string, unknown>;
};

export type CombinedResult = {
  /** The manifest fields plus the per-engine results. */
  manifest: RunManifest;
  engines: EngineResult[];
  /** Present when more than one engine ran. */
  comparisons?: PropertyComparison[];
  overall: VerificationStatus;
};

export type PropertyComparison = {
  /** The shared property id the engines were mapped onto. */
  propertyId: string;
  description: string;
  perEngine: { engine: EngineKind; status: PropertyStatus }[];
  agree: boolean;
  note?: string;
};

export const STATUS_PRIORITY: VerificationStatus[] = [
  "counterexample-found",
  "configuration-error",
  "tool-error",
  "inconclusive",
  "verified",
];

/**
 * Combine per-engine statuses into the overall verdict.
 *
 * Rules: any confirmed violation wins. A configuration error outranks a tool
 * error so the operator fixes the invocation first. No engine completing
 * cleanly means inconclusive, and verified requires every engine to report
 * verified. A run that a single engine could not finish is never verified.
 */
export const combineStatuses = (statuses: VerificationStatus[]): VerificationStatus => {
  if (statuses.some((s) => s === "counterexample-found")) return "counterexample-found";
  if (statuses.some((s) => s === "configuration-error")) return "configuration-error";
  if (statuses.some((s) => s === "tool-error")) return "tool-error";
  if (statuses.some((s) => s === "inconclusive")) return "inconclusive";
  if (statuses.length && statuses.every((s) => s === "verified")) return "verified";
  return "inconclusive";
};

/** Map the overall status onto the exit code of the verify subcommand. */
export const exitCodeOf = (status: VerificationStatus): number => {
  switch (status) {
    case "verified":
      return 0;
    case "counterexample-found":
      return 1;
    case "tool-error":
    case "configuration-error":
      return 2;
    case "inconclusive":
      return 3;
  }
};
