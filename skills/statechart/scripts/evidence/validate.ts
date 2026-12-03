// Structural validation for the normalized evidence JSON.
//
// serialize() validates before it writes, so a malformed contract can never
// reach the output folder. The validator is hand written: the skill carries no
// dependency beyond the Node standard library.

import {
  type CombinedResult,
  type CounterexampleTrace,
  type Diagnostic,
  type EngineEvidence,
  type EngineKind,
  type InputArtifact,
  type PropertyComparison,
  type PropertyEvidence,
  FORMAT_VERSION,
  type RunManifest,
  type StateEvidence,
  type ToolchainProvenance,
  type TraceEvent,
  type TransitionEvidence,
  type VerificationStatus,
} from "./types.ts";

const ENGINES: EngineKind[] = ["coyote", "spin", "tla", "lean"];
const STATUSES: VerificationStatus[] = [
  "verified",
  "counterexample-found",
  "inconclusive",
  "tool-error",
  "configuration-error",
];
const PROPERTY_STATUSES = ["passed", "violated", "inconclusive", "not-checked"];
const SEVERITIES = ["info", "warning", "error"];

const fail = (path: string, problem: string): never => {
  throw new Error(`evidence ${path}: ${problem}`);
};

const oneOf = <T extends string>(path: string, value: unknown, allowed: readonly T[]): T => {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    fail(path, `expected one of ${allowed.join(", ")}`);
  }
  return value as T;
};

const string = (path: string, value: unknown): string => {
  if (typeof value !== "string") fail(path, "expected a string");
  return value;
};

const optionalString = (path: string, value: unknown): string | undefined =>
  value === undefined ? undefined : string(path, value);

const number = (path: string, value: unknown): number => {
  if (typeof value !== "number" || !Number.isFinite(value)) fail(path, "expected a finite number");
  return value;
};

const optionalNumber = (path: string, value: unknown): number | undefined =>
  value === undefined ? undefined : number(path, value);

const strings = (path: string, value: unknown): string[] => {
  if (!Array.isArray(value)) fail(path, "expected an array");
  return value.map((entry, i) => string(`${path}[${i}]`, entry));
};

const record = (path: string, value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "expected an object");
  }
  return value as Record<string, unknown>;
};

const object = (path: string, value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "expected an object");
  }
  return value as Record<string, unknown>;
};

const optional = <T>(path: string, value: unknown, read: (path: string, value: unknown) => T): T | undefined =>
  value === undefined ? undefined : read(path, value);

const diagnostic = (path: string, value: unknown): Diagnostic => {
  const v = object(path, value);
  return {
    severity: oneOf(`${path}.severity`, v.severity, SEVERITIES as unknown as typeof SEVERITIES[number][]),
    message: string(`${path}.message`, v.message),
    code: optionalString(`${path}.code`, v.code),
  };
};

const diagnostics = (path: string, value: unknown): Diagnostic[] => {
  if (!Array.isArray(value)) fail(path, "expected an array");
  return value.map((entry, i) => diagnostic(`${path}[${i}]`, entry));
};

const sha256 = (path: string, value: unknown): string => {
  const text = string(path, value);
  if (!/^[0-9a-f]{64}$/.test(text)) fail(path, "expected a lowercase sha256 hex digest");
  return text;
};

const sourceLocation = (path: string, value: unknown) => {
  const v = object(path, value);
  return {
    file: optionalString(`${path}.file`, v.file),
    line: optionalNumber(`${path}.line`, v.line),
    method: optionalString(`${path}.method`, v.method),
  };
};

const traceEvent = (path: string, value: unknown): TraceEvent => {
  const v = object(path, value);
  return {
    sequence: number(`${path}.sequence`, v.sequence),
    actor: string(`${path}.actor`, v.actor),
    action: string(`${path}.action`, v.action),
    from: optional(`${path}.from`, v.from, record),
    to: optional(`${path}.to`, v.to, record),
    resource: optionalString(`${path}.resource`, v.resource),
    sourceLocation: optional(`${path}.sourceLocation`, v.sourceLocation, sourceLocation),
  };
};

const counterexample = (path: string, value: unknown): CounterexampleTrace => {
  const v = object(path, value);
  const events = v.events;
  if (!Array.isArray(events)) fail(`${path}.events`, "expected an array");
  return {
    id: string(`${path}.id`, v.id),
    propertyId: string(`${path}.propertyId`, v.propertyId),
    description: optionalString(`${path}.description`, v.description),
    events: events.map((entry, i) => traceEvent(`${path}.events[${i}]`, entry)),
  };
};

const propertyEvidence = (path: string, value: unknown): PropertyEvidence => {
  const v = object(path, value);
  return {
    id: string(`${path}.id`, v.id),
    description: string(`${path}.description`, v.description),
    status: oneOf(`${path}.status`, v.status, PROPERTY_STATUSES),
  };
};

const stateEvidence = (path: string, value: unknown): StateEvidence => {
  const v = object(path, value);
  return {
    id: string(`${path}.id`, v.id),
    label: optionalString(`${path}.label`, v.label),
    variables: optional(`${path}.variables`, v.variables, record),
  };
};

const transitionEvidence = (path: string, value: unknown): TransitionEvidence => {
  const v = object(path, value);
  return {
    id: string(`${path}.id`, v.id),
    from: string(`${path}.from`, v.from),
    to: string(`${path}.to`, v.to),
    action: optionalString(`${path}.action`, v.action),
    actor: optionalString(`${path}.actor`, v.actor),
  };
};

const engineEvidence = (path: string, value: unknown): EngineEvidence => {
  const v = object(path, value);
  const properties = v.properties;
  if (!Array.isArray(properties)) fail(`${path}.properties`, "expected an array");
  const statistics = optional(`${path}.statistics`, v.statistics, (p, s) => {
    const out: Record<string, number> = {};
    for (const [key, entry] of Object.entries(record(p, s)))
      out[key] = number(`${p}.${key}`, entry);
    return out;
  });
  return {
    engine: oneOf(`${path}.engine`, v.engine, ENGINES),
    engineVersion: optionalString(`${path}.engineVersion`, v.engineVersion),
    status: oneOf(`${path}.status`, v.status, STATUSES),
    assumptions: strings(`${path}.assumptions`, v.assumptions),
    limitations: strings(`${path}.limitations`, v.limitations),
    properties: properties.map((entry, i) => propertyEvidence(`${path}.properties[${i}]`, entry)),
    states: optional(`${path}.states`, v.states, (p, s) => {
      if (!Array.isArray(s)) fail(p, "expected an array");
      return s.map((entry, i) => stateEvidence(`${p}[${i}]`, entry));
    }),
    transitions: optional(`${path}.transitions`, v.transitions, (p, s) => {
      if (!Array.isArray(s)) fail(p, "expected an array");
      return s.map((entry, i) => transitionEvidence(`${p}[${i}]`, entry));
    }),
    traces: optional(`${path}.traces`, v.traces, (p, s) => {
      if (!Array.isArray(s)) fail(p, "expected an array");
      return s.map((entry, i) => counterexample(`${p}[${i}]`, entry));
    }),
    statistics,
    diagnostics: diagnostics(`${path}.diagnostics`, v.diagnostics),
  };
};

const provenance = (path: string, value: unknown): ToolchainProvenance => {
  const v = object(path, value);
  return {
    executable: optionalString(`${path}.executable`, v.executable),
    version: optionalString(`${path}.version`, v.version),
    source: optionalString(`${path}.source`, v.source),
  };
};

const inputArtifact = (path: string, value: unknown): InputArtifact => {
  const v = object(path, value);
  return {
    path: string(`${path}.path`, v.path),
    sha256: sha256(`${path}.sha256`, v.sha256),
    kind: string(`${path}.kind`, v.kind),
  };
};

const manifest = (path: string, value: unknown): RunManifest => {
  const v = object(path, value);
  if (v.formatVersion !== FORMAT_VERSION) {
    fail(`${path}.formatVersion`, `expected ${FORMAT_VERSION}`);
  }
  const engines = v.engines;
  if (!Array.isArray(engines) || !engines.length) fail(`${path}.engines`, "expected a non-empty array");
  const inputs = v.inputs;
  if (!Array.isArray(inputs)) fail(`${path}.inputs`, "expected an array");
  return {
    formatVersion: v.formatVersion as number,
    runId: string(`${path}.runId`, v.runId),
    startedAt: string(`${path}.startedAt`, v.startedAt),
    completedAt: optionalString(`${path}.completedAt`, v.completedAt),
    engines: engines.map((entry, i) => oneOf(`${path}.engines[${i}]`, entry, ENGINES)),
    inputs: inputs.map((entry, i) => inputArtifact(`${path}.inputs[${i}]`, entry)),
    configuration: record(`${path}.configuration`, v.configuration),
  };
};

const comparison = (path: string, value: unknown): PropertyComparison => {
  const v = object(path, value);
  const perEngine = v.perEngine;
  if (!Array.isArray(perEngine) || perEngine.length < 2) {
    fail(`${path}.perEngine`, "expected an array of at least two entries");
  }
  return {
    propertyId: string(`${path}.propertyId`, v.propertyId),
    description: string(`${path}.description`, v.description),
    perEngine: perEngine.map((entry, i) => {
      const e = object(`${path}.perEngine[${i}]`, entry);
      return {
        engine: oneOf(`${path}.perEngine[${i}].engine`, e.engine, ENGINES),
        status: oneOf(`${path}.perEngine[${i}].status`, e.status, PROPERTY_STATUSES),
      };
    }),
    agree: v.agree === true,
    note: optionalString(`${path}.note`, v.note),
  };
};

/** Validate and return the parsed evidence for a combined run. */
export const validateEvidence = (value: unknown): CombinedResult => {
  const v = object("evidence", value);
  const engines = v.engines;
  if (!Array.isArray(engines) || !engines.length) fail("evidence.engines", "expected a non-empty array");
  const comparisons = optional("evidence.comparisons", v.comparisons, (p, s) => {
    if (!Array.isArray(s)) fail(p, "expected an array");
    return s.map((entry, i) => comparison(`${p}[${i}]`, entry));
  });
  return {
    manifest: manifest("evidence.manifest", v.manifest),
    engines: engines.map((entry, i) => {
      const e = object(`evidence.engines[${i}]`, entry);
      return {
        evidence: engineEvidence(`evidence.engines[${i}].evidence`, e.evidence),
        provenance: provenance(`evidence.engines[${i}].provenance`, e.provenance),
        artifacts: strings(`evidence.engines[${i}].artifacts`, e.artifacts),
      };
    }),
    comparisons,
    overall: oneOf("evidence.overall", v.overall, STATUSES),
  };
};

/** Validate and write the JSON, refusing a contract that does not parse back. */
export const serializeEvidence = (result: CombinedResult): string => {
  validateEvidence(result);
  return `${JSON.stringify(result, null, 2)}\n`;
};
