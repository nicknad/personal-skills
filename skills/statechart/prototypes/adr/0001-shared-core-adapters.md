# ADR 0001 — shared core with engine adapters, not four forks

Date: 2026-12-03
Status: proposed (decided from measurement; the operator may override)

## Context

The handoff already drifted toward a shared core: `scripts/adapters/contract.ts`
defines one adapter interface (toolchain discovery, a bounded runner, evidence
normalization), and `verify/orchestrate.ts` owns process lifecycle, staging,
and publication. The pristine tree already has a two-mode shape (TLA+ and Lean
share `worker.ts`, `ir.ts`, and the output-staging/janitor/kill machinery).

## Measured evidence

- Duplication cost of four forks: the pristine skill's shared spine —
  `ir.ts` (15.3 KB), `run.ts` (18 KB), `pipeline.ts`, `passes/` (7 files),
  `backends/` (4 files), plus `worker.ts`/`janitor.ts`/`kill.ts` staging — is
  ~65 KB that every fork would carry. The four prototypes add engine-specific
  code that is genuinely disjoint (V2's evaluator, V3's advisor/generator,
  V4's translator, V1's image), but none of them rewrites the chart/report
  backends they feed.
- Change-cost probe: this session changed `ir.ts` consumers zero times and
  adapters three times; under four forks each adapter change would have been
  a cross-fork sync.
- The adapter contract survived two engines added in one session (Coyote,
  Spin) without touching the orchestrator: evidence for the seam's placement.
- Test time: the shared suite runs one command; forks would multiply CI
  minutes by four for the same coverage.

## Decision

One repo, one shared core (`scripts/`), with an adapter contract per
engine and a profile system for toolchains. The four products differ in
*inputs and checkers*, not in chart/report mechanics, so they share
those mechanics. A fork is justified only when a version needs to break
the output contract itself — none of the four does.

## Consequences

- A bad change to shared code can regress all versions; mitigated by the
  upstream suite running against the shared core in CI (V1 proves this is
  runnable in a container).
- Version-specific code lives in clearly named modules (`adapters/coyote`,
  `prototypes/v2-*`, ...) so extraction into a fork later remains possible.
- The Lean mode stays as-is: it is already a second "engine" sharing the
  same spine, which is the strongest precedent for this decision.
