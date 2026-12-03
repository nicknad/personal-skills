# ADR 0003 — Version 2: what "chart creation without TLC" can and cannot be

Date: 2026-12-03
Status: proposed

## Context

"Statechart creation" in the original is three distinguishable things
(read from `run.ts`/`pipeline.ts`, not the docs): static structure (SANY),
the explored state graph (TLC `-dump`, which the chart is actually made
of), and shortest bug paths (the same graph plus marks). The question was
which survives if TLC is removed.

## Measured evidence

The fragment evaluator (Node-only, ~1,400 lines) feeding the *unmodified*
pristine chart pipeline over the 33-case upstream corpus:

- **20/33 charts byte-identical** to the golden charts recorded from real
  TLC 1.7.4 (14 with byte-identical reports too; 6 more with only
  TLC-verbatim report fields differing).
- 9 chart differences, each with a named cause: 5 liveness-lasso cases
  (need a fairness-aware cycle search = another chunk of TLC), 2
  ACTION_CONSTRAINT drawing nuances, 2 shortest-path tie-breaks.
- 4 unsupported: the quantified-data cliff (record-sets, function sets,
  CHOOSE — TwoPhase/TwoPhaseFixed), TLC's error-driven partial draw
  (TypeGuard), one exotic operator (CounterGuard).
- Getting even this far required reimplementing subtle TLC behaviors:
  CONSTRAINT past-bound checking, ACTION_CONSTRAINT step exclusion with
  rule-checks on excluded successors, deadlock semantics, old-value
  state printing order, instance-qualified action labels, and the
  committed-corpus's bullet-form grammar.

## Decision

Ship V2, if at all, as an explicitly **unverified preview mode**: "chart
what a fragment evaluator explores, then ask TLC to confirm." It must
never present itself as checking. The TLC-backed path remains the product;
the fragment path is an authoring accelerator and a fallback when no Java
can exist. The alternative reading — static-structure charts — is a
different product and is not substituted silently.

## Consequences

- The honest headline is negative: the guarantee does not survive TLC's
  removal; only the picture does, and only for a fragment whose boundaries
  are now precisely known.
- Every future TLA+ feature request lands on the evaluator unless routed
  to the "ask TLC" path; the evaluator's scope must be defended or it
  grows into a second TLC (weeks-to-months, and still untrusted).
- The corpus + this fidelity harness make regressions in the fragment
  cheap to detect — that is the real asset produced here.
