# Implementation plan — file-level, keyed to the chosen direction

The operator picks which versions ship (decision 1). This plan assumes
the recommended shape — shared core with engine adapters (ADR 0001) —
and lists per-version work. Nothing below was started; each block is
sized from the prototype evidence.

## 0. Land the baseline first (any direction)

1. Commit the four modified tracked files separately from the handoff's
   new features: `pipeline.test.ts`'s Windows path fix belongs upstream;
   SKILL.md/statechart.ts/worker.ts changes land only with the version
   they describe.
2. Add `prototypes/` as-is (it is the evidence trail) plus a CI job that
   runs the two reference containers on every change to the skill:
   - baseline parity: `docker run statechart-baseline:<commit> ...`
   - V1 parity: same against `statechart-v1:<commit>`
   Both images build from `git -c core.autocrlf=false` archives of the
   commit under test (the CRLF trap is documented in baseline-report.md).
3. Fix the handoff defects found this session, in the handoff's tree:
   - `adapters/coyote/discover.ts`: probe the `COYOTE` path, not just
     the bare names on PATH (today the documented env var never works).
   - `adapters/coyote/run.ts`: fail on Coyote's "Assembly is not
     rewritten" warning (today an unrewritten run reports a spurious
     counterexample).
   - `adapters/spin/run.ts`: per-claim verification loop
     (`pan -a -N <claim>` per parsed claim; today a plain run checks
     only the first claim and can mask a liveness counterexample).
   - report template: don't print "finds no bug" wording under a
     violated property.

## 1. V1 — productionize the container

Files: `prototypes/v1-docker/Dockerfile` → move to the chosen image
home (still under the skill), plus `.github`-visible build script.

- [ ] Tag + digest-pin the canonical image; document pinning policy.
- [ ] SBOM with syft in the build; cosign sign; publish both artifacts.
- [ ] Startup smoke: one spec end-to-end under `--network none
      --read-only --tmpfs /tmp` as a CI gate.
- [ ] Decision for operator: also bake Lean (v4.34.1) or keep 18 skips.

## 2. V2 — only if the operator wants the preview mode

Files: `scripts/fragment/` (from `prototypes/v2-chart-without-tlc/`),
wired as `statechart preview SPEC.tla --out DIR`.

- [ ] Keep the fidelity harness (`run.ts` corpus diff) as a CI test.
- [ ] Label every output file with the unverified-preview disclaimer;
      the report must never print "TLC reached..." prose.
- [ ] Refuse (already does) everything beyond the fragment; surface the
      refusal list in `doctor`.
- [ ] Optional, only with explicit operator buy-in: liveness lassos for
      the 5 remaining corpus cases (≈ the evaluator's current size).

## 3. V3 — the two-product pipeline

Files: `scripts/advisor/` (Program.cs moves to a skill-owned tool
project), `scripts/generate.ts`, `adapters/coyote/*` (exists).

- [ ] Advisor: add the n/a classes (records, interfaces, DI builders,
      test files) that the labeled set exposed; add the
      rewritten-assembly assertion to every run.
- [ ] Generator: descriptor → file into a scratch project (never the
      user's repo), coyote rewrite + test, parse verdicts into the
      evidence tree (handoff's `result.json`).
- [ ] Measurements to add before shipping claims: Stryker.NET score on
      the fixture; a labeled set for a real service repo; 1k-iteration
      flakiness run; advisor runtime on a 1M-LOC repo.

## 4. V4 — per the operator's reading

Reading (a) (TLA+ in, Spin out) files: `scripts/tla2pml/` (from
`prototypes/v4-spin/translate.ts`) + `adapters/spin/run.ts` (exists).

- [ ] Refusal list surfaced to the operator on every translation.
- [ ] BFS + trail post-processing if shortest-witness reporting matters.
- [ ] Decide explicitly that bug-path charts from trails are the chart
      product for this engine, or build the pan-state-value extraction
      (embedded C hooks) if the full graph must be drawn.
- [ ] Bounding strategy for unbounded naturals (byte truncation is a
      silent wrong-answer risk today; make it loud).

Reading (b) (Promela-native): keep the handoff's `verify --engine spin`
path as the product; drop the translator; document that the TLA+ corpus
does not apply.

## 5. Docs to update in the same changes

- SKILL.md: one section per shipped version; the unverified-preview
  wording for V2; the trust-boundary paragraphs from
  capability-matrix.md.
- references/: engines.md gets the measured table from measurements.md.
- Each prototype README links its measurements; delete nothing.
