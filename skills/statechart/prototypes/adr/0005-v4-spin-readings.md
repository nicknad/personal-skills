# ADR 0005 — Version 4: which "replace TLC with Spin" reading to prototype

Date: 2026-12-03
Status: proposed (the choice between readings is reserved for the operator)

## Context

Two different products hide in "a Promela/Spin version instead of the
Java/TLC path":

- **Reading (a)**: keep the TLA+ input contract (`SPEC.tla` + `.cfg`),
  replace the checker with Spin via a TLA+→Promela translation.
- **Reading (b)**: replace the input language itself — Promela-native
  input, Spin-native product (the handoff's `verify --engine spin` plus
  `test/spin-corpus` sketches this).

They differ in who owns fidelity: in (a) fidelity is a measurable
engineering quantity (translation loss); in (b) it is undefined because
nothing is translated — and neither the corpus, the views, nor the
TLC-shaped chart/report applies.

## Measured evidence (reading (a), DieHard differential against TLC goldens)

- Verdict agreement: TypeOK holds in both; NotSolved breaks in both; both
  counterexamples end at the puzzle solution `big=4, small=3`.
- Translation losses, each caught and fixed or refused by the translator:
  - Successor-state vs sequential assignment: the naive emission silently
    produced a *wrong model* (`small - (big - big)` = 0); fixed with
    per-step old-value snapshots; backward primed references are refused
    with a named error rather than mistranslated.
  - No conditional expressions in Promela: `IF` becomes `if-fi` at the
    assignment level; refused inside guards/LTL.
  - Statement-level state granularity: 714 stored states naive → 336 with
    `atomic` → 144 with `hidden` snapshots, vs TLC's 16; the residual is
    the never-claim product — the counts can never match numerically.
  - Counterexample shape: Spin's DFS trail is 56 steps where TLC reports
    the shortest 6; shortest-witness reporting needs BFS plus trail
    post-processing.
  - **No state dump**: `pan -d` prints the transition FSM without
    per-state variable values, so the original's explored-graph chart
    cannot be rebuilt from Spin evidence without new machinery (embedded-C
    state hooks or instrumented exhaustive simulation). Bug-path charts
    from trails are possible and replayable.
- Spin side sanity: all six handoff spin-corpus known-bug models
  reproduce their expected statuses under the pinned toolchain image
  (Spin 6.5.2, sha256-pinned; mutex-ltl requires the per-claim protocol
  `pan -a -N <claim>` — a safety default claim otherwise masks the
  liveness counterexample).

## Decision

Prototype reading (a) was chosen for measurement because it preserves the
original input contract far enough to make translation loss *observable*
— which is the whole question. Reading (b) remains a valid *separate*
product: simpler (no translator to build or trust), but it abandons the
TLA+ corpus, views, and chart mechanics that define this skill. The
operator chooses which product (or both) ships.

## Consequences (per reading)

- (a): the translator is a permanent trust boundary ("Spin proved the
  Promela, not your TLA+"); every TLA+ feature beyond the fragment needs
  an explicit refusal list; the chart/report product degrades to
  bug-path-from-trail unless new extraction machinery is built.
- (b): no translation risk, but the skill becomes "a Spin wrapper" and
  the four-version framing collapses into "keep the original + add a
  Promela tool" — which is roughly what the handoff already built.
