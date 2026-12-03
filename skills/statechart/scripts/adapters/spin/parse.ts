// Parsing Spin's and pan's output into verdict pieces.
//
// pan always exits 0 after a completed search, even when it finds a violation,
// so every verdict comes from reading the output text, never the exit code.

export type SpinViolation = {
  kind: "assertion" | "invalid-end-state" | "acceptance-cycle" | "depth-limit";
  /** The verifier's own message, without the pan: prefix. */
  message: string;
  depth: number | undefined;
};

export type PassResult = {
  violations: SpinViolation[];
  /** pan's own error counter from the State-vector summary line. */
  errors: number;
  statesStored: number | undefined;
  transitions: number | undefined;
  depthReached: number | undefined;
  stateVectorBytes: number | undefined;
  /** True when pan printed that the search did not finish. */
  truncated: boolean;
  /** True when the depth budget was the reason the search stopped. */
  depthExceeded: boolean;
  /** True when pan ran out of memory. */
  outOfMemory: boolean;
  /** Elapsed seconds pan printed. */
  elapsed: number | undefined;
  /** Lines pan printed before the first violation, for the report. */
  trailFile: string | undefined;
};

const VIOLATION = /^pan:\d+: (assertion violated .*?|invalid end state|acceptance cycle|depth limit reached)(?: \(at depth (\d+)\))?$/;
const SUMMARY = /^State-vector (\d+) byte, depth reached (\d+), errors: (\d+)/;
const STORED = /^\s*([\d.]+(?:e[+-]\d+)?) states, stored/;
const TRANSITIONS = /^\s*([\d.]+(?:e[+-]\d+)?) transitions \(= stored\+matched\)/;
const ELAPSED = /^pan: elapsed time ([\d.]+) seconds?/;
const TRAIL = /^pan: wrote (.+\.trail)/;

/** Read one pan run's complete output. */
export const parsePanOutput = (text: string): PassResult => {
  const violations: SpinViolation[] = [];
  let errors: number | undefined;
  let statesStored: number | undefined;
  let transitions: number | undefined;
  let depthReached: number | undefined;
  let stateVectorBytes: number | undefined;
  let truncated = false;
  let depthExceeded = false;
  let outOfMemory = false;
  let elapsed: number | undefined;
  let trailFile: string | undefined;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const violation = VIOLATION.exec(line);
    if (violation) {
      const kind =
        violation[1].startsWith("assertion")
          ? "assertion"
          : violation[1].startsWith("invalid end state")
            ? "invalid-end-state"
            : violation[1].startsWith("acceptance cycle")
              ? "acceptance-cycle"
              : "depth-limit";
      violations.push({
        kind,
        message: violation[1],
        depth: violation[2] === undefined ? undefined : Number(violation[2]),
      });
      continue;
    }
    const summary = SUMMARY.exec(line);
    if (summary) {
      stateVectorBytes = Number(summary[1]);
      depthReached = Number(summary[2]);
      errors = Number(summary[3]);
      continue;
    }
    const stored = STORED.exec(line);
    if (stored) {
      statesStored = Math.round(Number(stored[1]));
      continue;
    }
    const trans = TRANSITIONS.exec(line);
    if (trans) {
      transitions = Math.round(Number(trans[1]));
      continue;
    }
    if (line === "Warning: Search not completed") truncated = true;
    if (line.startsWith("error: max search depth too small")) depthExceeded = true;
    if (line.startsWith("pan: out of memory") || line.startsWith("error: memory allocation failed"))
      outOfMemory = true;
    const time = ELAPSED.exec(line);
    if (time) elapsed = Number(time[1]);
    const trail = TRAIL.exec(line);
    if (trail) trailFile = trail[1];
  }
  return {
    violations,
    errors: errors ?? 0,
    statesStored,
    transitions,
    depthReached,
    stateVectorBytes,
    truncated,
    depthExceeded,
    outOfMemory,
    elapsed,
    trailFile,
  };
};

/** The ltl claims spin -a reports, in declaration order. */
export const parseClaims = (generationOutput: string): string[] => {
  const match = /the model contains \d+ never claims?: (.+)/.exec(generationOutput);
  if (!match) return [];
  return match[1]
    .split(",")
    .map((name) => name.trim())
    .filter(Boolean);
};

export type TrailEvent = {
  sequence: number;
  actor: string;
  action: string;
  values: Record<string, string>;
};

/**
 * The structured event convention. A model prints one event per line:
 *
 *   @SC_EVENT|actor|action|key=value,key=value
 *
 * Fields must not contain a vertical bar or a newline. Key-value values must
 * not contain a comma or an equals sign: write them with dashes, as in
 * cache-version=2. The replay prints the events in execution order, and the
 * extractor never invents an event the replay did not print.
 */
export const EVENT_PREFIX = "@SC_EVENT|";

export const parseEventLine = (line: string): TrailEvent | null => {
  if (!line.startsWith(EVENT_PREFIX)) return null;
  const parts = line.slice(EVENT_PREFIX.length).split("|");
  if (parts.length < 2) return null;
  const [actor, action, valuesText = ""] = parts;
  const values: Record<string, string> = {};
  for (const pair of valuesText.split(",").filter(Boolean)) {
    const equals = pair.indexOf("=");
    if (equals === -1) continue;
    values[pair.slice(0, equals)] = pair.slice(equals + 1);
  }
  return { sequence: 0, actor, action, values };
};

/** Read a trail replay and number the events in the order pan printed them. */
export const parseTrailReplay = (text: string): TrailEvent[] => {
  const events: TrailEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    const event = parseEventLine(line.trimEnd());
    if (event) events.push({ ...event, sequence: events.length });
  }
  return events;
};

/** The violation a replay restates, without pan's decoration. */
export const parseReplayViolation = (text: string): SpinViolation | null => {
  for (const line of text.split(/\r?\n/)) {
    const match = VIOLATION.exec(line.trimEnd());
    if (match) {
      const kind =
        match[1].startsWith("assertion")
          ? "assertion"
          : match[1].startsWith("invalid end state")
            ? "invalid-end-state"
            : match[1].startsWith("acceptance cycle")
              ? "acceptance-cycle"
              : "depth-limit";
      return { kind, message: match[1], depth: match[2] === undefined ? undefined : Number(match[2]) };
    }
  }
  return null;
};
