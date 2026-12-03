# Measurements (all numbers observed this session, commands in baseline-report.md)

## Images

| Image | Size | Cold build | Notes |
| --- | --- | --- | --- |
| node:22-bookworm-slim (shared base) | ~216 MB | pull ~20 s | digest `be979e55…` |
| statechart-baseline:398a438 (Node only + procps) | ~240 MB | ~25 s + 5.4 MB context | upstream suite, no Java |
| statechart-v1:prototype (JDK + tla2tools + procps) | **716 MB** | ~40 s | JRE variant was 620 MB but fails the fuzz oracle (source-file java) |
| statechart-spin:prototype (Spin 6.5.2 + gcc) | **402 MB** | ~3 min (compiles Spin) | sha256-pinned tarball |
| fat alternative (not built) | ~1.8 GB est. | — | V1 + dotnet SDK (~700 MB) + Spin (~400 MB) |

- **Reproducibility**: two clean builds of the identical V1 context →
  **11/11 content layer digests byte-identical**; image IDs differ only by
  config timestamps. Pin the canonical image digest; SOURCE_DATE_EPOCH work
  would be needed for image-ID parity.
- Startup: a full suite run inside V1 completes in ~11 min on this host
  (incl. live-TLC corpus runs); a single-spec end-to-end run is seconds.
- Offline: V1's parity suite ran with **no network**, `--read-only` (with
  `--tmpfs /tmp`, the skill's scratch dirs need a writable temp), non-root
  user baked in; Spin image runs `--network none` for full verification.

## Upstream suite parity

| Environment | tests | pass | fail | skipped | exit |
| --- | --- | --- | --- | --- | --- |
| Docker baseline (Node-only, procps) | 491 | **403** | **0** | **88 (TLA2TOOLS/lean)** | **0** |
| **Docker V1 (real TLC baked in)** | **524** | **506** | **0** | **18 (lean only)** | **0** |

The Docker baseline is the directly executed equivalent of the CI
environment (same tree, Node 22, no Java); upstream CI runs green on the
same bytes. Earlier failures were all environmental, root-caused and
fixed: CRLF shebangs from `core.autocrlf` (exit 127 on every fake-java
spawn), missing `ps` (3 signal tests), JRE-only (config-fuzz source-file
java).

The +33 tests in V1 are the live-TLC corpus runs: TLC 1.7.4 inside the
container re-runs every corpus model and reproduces the committed golden
`chart.mmd`/`report.md` byte-for-byte, plus `agrees()` independent
plain-TLC cross-checks of every holds/breaks verdict.

## Version 2 — chart fidelity without TLC

33 corpus cases: **20/33 charts byte-identical** (14 also report-identical),
9 diffs with named causes (5 liveness lasso, 2 ACTION_CONSTRAINT nuances,
2 tie-breaks), 4 unsupported (quantified-data ×2, TLC error semantics,
one operator). Full table: `v2-chart-without-tlc/fidelity.md`.

## Version 3 — advisor and generator

- Advisor: fixture 5 ready / 4 other; AsyncEx 1 ready / 62 needs-seam;
  Foundatio 27 ready / 410 needs-seam (types). Hand-labeled 21-type
  product-code sample: ready precision 16/16, recall 16/16, 3-way
  accuracy 19/21 (two thread-based types misfiled needs-seam), n/a
  classes (records, interfaces, builders, test files) unhandled.
- Generator under Coyote 1.7.11, 100 iterations each, rewritten
  assemblies:

| Target | P1 | P2 | Reading |
| --- | --- | --- | --- |
| FaultyWorkerService (known bug) | bug found | bug found | known-bug fixture caught |
| IgnoreRejectService (M1) | bug found | bug found | killed |
| NoLockWorkerService (M2) | bug found | **no bug** | killed via P1; P2 correctly holds for this mutant |
| StalePublishWorkerService (M3) | bug found | bug found | killed |
| SerializedWorkerService (clean) | no bug | no bug | no false positives |

- **Mutation score: 3/3 injected mutants killed** (7/8 assertions fire; the
  silent one is semantically right). Not yet measured: Stryker.NET full
  mutation pass, assisted-vs-generated reviewer time, >100-iteration
  flakiness.
- Operational trap measured: unrewritten assemblies yield a spurious
  deadlock "bug" on iteration 1 — runs must fail on Coyote's
  "Assembly is not rewritten" warning.

## Version 4 — TLC vs Spin on the translated bounded model (DieHard)

| Check | TLC (golden) | Spin (translated) |
| --- | --- | --- |
| TypeOK | holds | errors: 0 |
| NotSolved | breaks (6-step shortest path) | errors: 1 (56-step DFS trail) |
| Counterexample end state | big=4 small=3 | big=4 small=3 (trail replay) |
| Distinct states | 16 | 714 naive / 336 atomic / 144 hidden (claim-product; never numerically equal) |
| State-value dump | `-dump` gives every binding | none (pan -d = FSM only) → the original chart cannot come from Spin evidence as-is |

Spin corpus sanity: 6/6 handoff models reproduce expected statuses
(mutex-ltl via `pan -a -N EventuallyBothCritical`).

## Coyote host tooling observations

- coyote 1.7.11 on .NET SDK 11 needs `DOTNET_ROLL_FORWARD=Major`; the
  handoff's `COYOTE` env var alone does not resolve the tool (PATH or fix
  the discovery bug); the handoff's report template prints "finds no bug"
  wording on violated properties.
