# Version 2 prototype — chart creation without TLC

## What "statechart creation" means in the original

Read from the pristine code (`scripts/run.ts`, commit 398a438), not the docs:

1. **Static structure** — what SANY extracts (actions, variables, config).
   SANY output is never drawn. It only feeds the checker.
2. **Explored state graph** — what TLC's `-dump dot,actionlabels` writes
   for the `ChartRun`: every reachable state's variable bindings and every
   step's action name. **This is what the chart is made of.** The view
   (`state`/`step`/`group`) projects it; marks come from TLC's invariant
   checks per state; past-bound and excluded-step states are grafted from
   TLC's counterexamples; deadlock ends come from TLC's deadlock reports.
3. **Shortest bug paths** — computed from the same graph plus marks, and
   drawn whenever the graph exceeds the 500-state budget.

So "decouple chart creation from TLC" means replacing 2 and 3's data
source. A static diagram from 1 would be a *different product*: no states,
no arrows with real guards, no marks, no bug paths. This prototype does not
substitute it silently.

## What this prototype is

A ~1,400-line TypeScript fragment evaluator (`fragment.ts`) and explorer
(`run.ts`) that reads the corpus `.tla`/`.cfg` files directly, explores the
state graph itself, evaluates invariants per state, finds deadlocks,
honors `CONSTRAINT` (past-bound states) and `ACTION_CONSTRAINT` (excluded
steps), and feeds a `CheckResult`-shaped shim into the **unmodified
pristine pipeline** (`ir.ts`, `passes/`, `pipeline.ts`, `backends/`) —
the same chart compiler the original uses. No Java, no TLC, no SANY.

The measurement: for every corpus case, compare the generated `chart.mmd`
byte-for-byte against the committed golden chart (recorded from real
TLC 1.7.4), and classify every difference by its cause.

## Run it

From `pstack/skills/statechart`:

```sh
node --disable-warning=ExperimentalWarning \
  prototypes/v2-chart-without-tlc/run.ts [--case NAME] [--out DIR]
```

`--out` receives each case's chart, report, a copy of the golden, and a
summary table in `fidelity.md`. Latest full-run result is committed at
[fidelity.md](./fidelity.md).

## Measured result (2026-12-03)

33 corpus cases:

| Outcome | Count | Meaning |
| --- | --- | --- |
| chart + report byte-identical | 14 | the whole artifact matches TLC's |
| chart byte-identical, report prose differs | 6 | chart matches; report differs only in TLC-verbatim fields (`tlc.out` is a synthetic notice, and bug-path prose for rules whose TLC counterexample text the shim does not emulate) |
| chart differs, cause named | 9 | below |
| unsupported, cause named | 4 | below |

The 9 chart differences:

- **5 liveness property bugs** (CounterInstance, CounterLoop, HiddenClock,
  PickWorker, MediaPlayerProps): the golden charts draw the lasso of a
  broken `<>`-property. The fragment does state-predicate and `[]`-safety
  checking only; checking `<>` needs a lasso search plus fairness
  semantics, which is a liveness checker, i.e. another chunk of TLC.
- **2 `ACTION_CONSTRAINT` drawing nuances** (CounterTieInGraph,
  CounterView): TLC draws an excluded step only when a shortest bug path
  ends with it, and merges marks accordingly; the fragment's excluded-step
  bookkeeping disagrees on one arrow / one mark granularity.
- **2 tie-breaks** (SpacedNames, MediaPlayerFixed): the shortest bug path
  and arrow order have equal-length alternatives; TLC's traversal order
  picks a different one than the fragment's BFS.

The 4 unsupported:

- **TwoPhase, TwoPhaseFixed**: record-set constructors
  `[f : S]`, function sets `[S -> T]`, CHOOSE — the quantified-data part
  of TLA+ that the fragment deliberately does not re-implement.
- **TypeGuard**: TLC *errors* (function application out of range) while
  checking an invariant, which stops the drawing run and produces a
  partial chart plus a "TLC stopped the drawing run" note. The fragment
  reports the case instead of emulating TLC's error-driven partial draw.
- **CounterGuard**: a `Lookup` operator beyond the fragment grammar.

## The honest conclusion

- The explored-graph creation **does survive without TLC**, for the
  arithmetic/guard/UNCHANGED/record/tuple/set fragment, with marks, dead
  ends, past-bound grafts, excluded steps, and byte-identical charts on
  20/33 corpus cases.
- What does not survive is the **guarantee**: the original's verdicts come
  from the pinned, checksummed TLC 1.7.4; the fragment's come from
  ~1,400 lines of bespoke evaluator. A fragment chart is *unchecked
  output*, not verified evidence. The 9 diffs and 4 unsupported cases are
  exactly where the remaining value of the real checker concentrates:
  liveness, error semantics, quantified data, and traversal-order parity.
- The report's TLC-verbatim fields (`tlc.out`, counterexample transcripts)
  cannot be reproduced without faking TLC's message formats; the
  prototype refuses to fake them and records the difference instead.

Cost estimate to close the remaining gaps: a lasso/fairness checker and
tie-break parity are each on the order of the existing evaluator's size;
record-sets/functions/CHOOSE more than double it. None of that restores
the TLC trust boundary — it only enlarges the bespoke one.
