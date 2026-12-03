# The normalized evidence contract

Every verify and replay run writes the same evidence tree, no matter which
engines ran. The presentation layer reads only this contract, so a report
never depends on an engine's raw output format.

## The output tree

```text
statechart-output/
├── manifest.json      the run: ids, input hashes, configuration
├── result.json        the complete normalized evidence, validated on write
├── report.md          the human report
│
├── charts/
│   ├── chart.mmd      the TLC statechart, when --engine tla produced one
│   ├── sequence.mmd   the counterexample as a sequence of named steps
│   └── model.mmd      a structural overview of the Promela or C# inputs
│
├── coyote/
│   ├── engine-report.txt         the raw coyote test output
│   ├── trace.json                the deterministic schedule of the bug
│   └── reproduction-info.json    method, seed, and the replay command
│
├── spin/
│   ├── model.pml                 the model as verified
│   ├── verifier-output.txt       the raw pan output of every pass
│   ├── counterexample.trail      the raw trail file
│   └── counterexample.txt        the trail replayed, events in order
│
├── tla/
│   ├── report.md                 the legacy TLC report text
│   ├── engine-report.txt         what TLC printed (tlc.out)
│   ├── chart.mmd                 the legacy statechart, when it drew one
│   └── tlc-<RULE>.out            per-rule outputs, as the legacy command
│
└── logs/
    ├── orchestration.log         what the orchestrator did, with timestamps
    └── engine.log                the engines' raw output
```

Only the files of the engines that ran are created. Nothing is a placeholder:
a missing chart means the engine produced no graph, a missing trail means no
counterexample was found.

## result.json

`formatVersion` is 1. The file is validated against the contract before it
is written, so a malformed contract cannot reach the output folder. The main
types:

```typescript
type VerificationStatus =
  | "verified" | "counterexample-found" | "inconclusive"
  | "tool-error" | "configuration-error";

interface EngineEvidence {
  engine: "coyote" | "spin" | "tla" | "lean";
  engineVersion?: string;          // absent when the tool never ran
  status: VerificationStatus;
  assumptions: string[];           // what the run takes for granted
  limitations: string[];            // what the run cannot claim
  properties: { id: string; description: string;
    status: "passed" | "violated" | "inconclusive" | "not-checked" }[];
  states?: StateEvidence[];        // absent unless the engine produced them
  transitions?: TransitionEvidence[];
  traces?: CounterexampleTrace[];  // absent unless a counterexample exists
  statistics?: Record<string, number>;
  diagnostics: { severity: "info" | "warning" | "error";
    message: string; code?: string }[];
}
```

Absent and empty are different things, and the contract keeps them apart: an
engine that explored a model and found no states writes `states: []`, an
engine that produces no state records at all omits the field.

## What the verdicts mean

| Status | Meaning |
| --- | --- |
| `verified` | Every selected check completed within its budget without a violation. Coyote's part of that is systematic testing within the budget; Spin's part is exhaustive over the finite model. |
| `counterexample-found` | At least one engine found a concrete failing execution and preserved it. |
| `inconclusive` | No violation was found, but a check stopped at a budget: an incomplete check is never a pass. |
| `tool-error` | The toolchain failed before checking completed. |
| `configuration-error` | The invocation was wrong; the message says what to fix. |

Exit codes: 0 verified, 1 counterexample found, 2 configuration or tool
error, 3 inconclusive, 130 or 143 on SIGINT or SIGTERM. The legacy positional
TLA+ and Lean commands keep their own exit codes: 0, 1, 2, 130, 143.

## Combined runs

`--engine both` runs Coyote and Spin independently: one engine's failure
never stops the other, and each engine's raw output and counterexample are
preserved separately. The report presents each engine on its own before the
combined verdict, and a disagreement is reported as a disagreement with both
engines' assumptions beside it, because a property with the same name in two
engines is still two different statements.
