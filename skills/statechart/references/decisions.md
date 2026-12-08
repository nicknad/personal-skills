# Statechart decisions

Status: accepted, 2026-12-04. Supersedes the prototype decision records of
2026-12-03.

The measured prototypes were exploratory: four candidate directions for the
old single TLA+ skill. The shipped product chose a different, smaller shape.
This page records that shape and why the other directions were rejected, so a
future contributor does not re-litigate them from scratch.

## Shipped shape

One base skill, `statechart`, owns the CLI, the evidence tree, exit codes,
replay, and rendering. Its `scripts/` folder holds one shared core with an
adapter per engine. Four engine skills hold only workflow:

- `statechart-tla`: TLC over a `.tla` spec and `.cfg`.
- `statechart-lean`: Lean 4 proof audit.
- `statechart-coyote`: Coyote over a .NET test project.
- `statechart-spin`: Spin over a Promela `.pml` model.

The engine split is documentation, not a code fork. Copying an engine skill
without the base breaks it.

## Accepted decisions

1. **Shared core with engine adapters, not four forks.** The shared spine is
   roughly 65 KB (`ir.ts`, `run.ts`, `pipeline.ts`, `passes/`, `backends/`,
   plus staging). The four products differ in inputs and checkers, not in
   chart/report mechanics. A fork is justified only when a product must break
   the output contract; none does. Lean already proved the pattern by being a
   second mode over the same spine.

2. **TLA+ stays the default chart engine.** Its verdicts come from pinned TLC
   1.7.4, and the chart is the explored state graph. Nothing in the research
   replaced that trust boundary.

3. **Lean stays its own mode.** A proof audit is not a concurrency run, so it
   does not belong behind `verify --engine`.

4. **Coyote ships as verification only.** The skill runs a test the operator
   wrote. It does not classify the code or generate the test.

5. **Spin is Promela-native.** The operator supplies a `.pml` model. There is
   no TLA+ input path through Spin.

## Rejected directions

### V1: the original skill in a Docker image

Measured: a 716 MB image (Node + Temurin 25 JDK + tla2tools 1.7.4 + procps)
ran the upstream suite offline, read-only, non-root: 524 tests, 506 pass, 0
fail, 18 Lean skips. Digest- and checksum-pinned; two clean builds produced
byte-identical content layers.

Rejected because production kept the host-toolchain path: `doctor` reports what
is installed, and `mise` can install TLA+ and Lean on first use. A container is
a second distribution channel with no product behavior behind it.

Reopen if the skill must run in a pinned, offline, no-network environment.
Keep the measured lessons if it is revisited: use the JDK, not the JRE,
because the config-fuzz test runs `java ... ConfigOracle.java` in source-file
mode; slim images need `procps` for the signal tests; build from an LF archive
because a Windows checkout poisons shebangs with CRLF.

Amended 2026-12-08: reopened for TLA+, Spin, and Lean as toolchain images.
Coyote stays on the Windows host. See the execution amendment below.

### V2: charts without TLC

Measured: a Node-only fragment evaluator feeding the unmodified chart pipeline
produced 20/33 corpus charts byte-identical to the TLC goldens (14 also with
byte-identical reports). Nine charts differed with named causes (5 liveness
lassos, 2 `ACTION_CONSTRAINT` nuances, 2 shortest-path tie-breaks). Four cases
were unsupported (quantified data, TLC's error-driven partial draw, one exotic
operator). Re-running the harness on the current pipeline reproduced exactly
those totals.

Rejected because the picture survives TLC's removal but the guarantee does
not. A fragment chart is unchecked output, not verified evidence. Shipping it
would put two differently trusted products behind one command.

Reopen only as an explicitly unverified preview mode, never as verification.
The fidelity harness is the asset to recover first.

### V3: Coyote advisor and test generator

Measured: a syntax-only Roslyn advisor ran over the fixture, Nito.AsyncEx, and
Foundatio without building them. On a 21-type hand-labeled sample it scored
16/16 ready-class precision and recall, with known misfiles for thread-based
types and missing n/a classes. The generator emitted complete `[Test]` classes;
3/3 injected mutants were killed and the clean target stayed clean over 100
iterations. The run also exposed that an unrewritten assembly produces a
spurious deadlock on iteration 1.

Rejected because the shipped Coyote product verifies tests the operator wrote.
Code classification and test generation are a separate authoring product, and
the generated tests' doubles remain their trust boundary. The unrewritten
assembly failure is already handled: the Coyote adapter treats "not rewritten"
or uncontrolled concurrency as a limitation instead of a bug.

Reopen only as a separate authoring tool for `statechart-coyote`. Do not fold
generation into `verify`: a generated test that passes because its double is
wrong is worse than no test.

### V4(a): TLA+ input, Spin checker

Measured on DieHard against the TLC goldens: verdicts agreed (`TypeOK` holds,
`NotSolved` breaks, both counterexamples end at `big=4, small=3`). The costs
were named: translation is a permanent trust boundary; the DFS witness was 56
steps against TLC's shortest 6; and `pan -d` dumps the FSM without per-state
variable values, so the explored-graph chart cannot be rebuilt from Spin
evidence without new machinery.

Rejected in favor of V4(b), the Promela-native product that shipped.

Reopen only if TLA+ input compatibility for Spin becomes a hard requirement.
Budget for a refusal list, shortest-witness post-processing, and a new chart
extraction path.

### V4(b): Promela-native Spin

Adopted as `statechart-spin`. The operator's model is the Promela file; there
is no translation loss because nothing is translated. The TLA+ corpus, views,
and TLC-shaped chart product do not apply, and the skill says so.

## Amendment: execution environments (2026-12-08)

The earlier decision kept every engine on host toolchains. The operator now
wants a different split:

- TLA+, Spin, and Lean run primarily in Docker images. Each image carries only
  its engine toolchain and Node; the skill directory is mounted read-only at
  run time, so the CLI stays the version in this repository.
- Coyote runs primarily on the Windows host. It builds the operator's .NET
  project with the host SDK and invokes the host `coyote` CLI, so a container
  would not see the project's toolchain or NuGet state.

This is a deployment choice, not a reversal of the V1 rejection. The images
are toolchain carriers, not a second copy of the product. Host toolchains
remain a fallback when Docker is unavailable.

Consequence: `verify --engine both` runs Coyote and Spin in one process, so
the two engines must be in the same environment. In the primary split, run
Coyote on the host and Spin in its image as two commands and compare the
reports. Use `--engine both` only on the host fallback when both host
toolchains are installed.

## Where the evidence lives

The full prototype tree was removed from HEAD on 2026-12-04 because it was
larger than the live skill and its decision pages had gone stale. It remains
at commit `9b6395f`:

```sh
git show 9b6395f:skills/statechart/prototypes/README.md
git show 9b6395f:skills/statechart/prototypes/measurements.md
git show 9b6395f:skills/statechart/prototypes/capability-matrix.md
git show 9b6395f:skills/statechart/prototypes/baseline-report.md
git show 9b6395f:skills/statechart/prototypes/adr/0001-shared-core-adapters.md
```

To restore the whole tree for an experiment:

```sh
git checkout 9b6395f -- skills/statechart/prototypes
```

All measurements above were observed on 2026-12-03 on one host. Treat them as
dated evidence, not current benchmarks.

## Lessons worth keeping without the prototypes

- A counterexample is only as good as the trust boundary under it: TLC for
  TLA+, Lean's kernel for proofs, the rewrite plus the doubles for Coyote, the
  finite model for Spin.
- Spin liveness needs one acceptance pass per claim (`pan -a -N <claim>`); a
  plain safety run can mask a liveness counterexample.
- Coyote runs must prove the assembly was rewritten before trusting a bug.
- TLA+ and Spin state counts are never numerically comparable: Spin counts the
  claim product, TLC counts variable assignments.
