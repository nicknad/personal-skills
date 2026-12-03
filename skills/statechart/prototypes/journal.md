# Takeover work journal — statechart

Working record of the investigation. Facts are dated and sourced; conclusions
link to the fact that produced them. Nothing here is a decision — decisions
reserved for the operator are listed in `decisions-for-operator.md`.

## Environment inventory (observed 2026-12-03)

- Host: Windows, pwsh. `git` 2.56.1, `node` v26.14.0 (fnm), `dotnet` 11.0.100,
  `docker` client+server 29.10.1 (Linux containers, 16 CPUs, ~9.7 GiB VM RAM per
  `docker stats`; `wsl -l -v` reports **no installed WSL distributions**, so
  Docker Desktop runs its own VM).
- **No host Java, Spin, gcc, mise, or Lean** (`where.exe` finds none).
  `dotnet nuget list source` shows nuget.org enabled.
- Repo: shallow clone (depth 1) of `https://github.com/cursor/plugins.git`,
  single commit `398a438` = pristine upstream. `origin/main` matches.
- CI (`.github/workflows/validate-plugins.yml`): `ubuntu-latest`, Node 22,
  `npm install --no-save ajv ajv-formats fast-check@4.5.3`, then
  `node --disable-warning=ExperimentalWarning --test pstack/skills/*/scripts/test/*.test.ts`.
  **No Java, no .NET, no Spin, no Lean in CI** — the suite runs against
  recorded tool output (see below).

## Handoff evidence (uncommitted tree vs pristine 398a438)

Modified (tracked): `SKILL.md`, `scripts/statechart.ts`, `scripts/worker.ts`,
`scripts/test/pipeline.test.ts` (the last is only Windows path-separator fixes
— evidence the prior session fought Windows-native test runs).

Untracked (new): `example/cache-db-race/**` (C# Coyote project + Promela
models, 3 variants, 4 properties), `references/{coyote,engines,evidence,promela}.md`,
`scripts/adapters/{contract.ts,coyote/*,spin/*,tla/run.ts}`, `scripts/evidence/*`
(normalized evidence, format 1), `scripts/present/*`, `scripts/verify/*`
(cli, main, orchestrate, doctor), and tests: `combined`, `coyote-live`,
`doctor`, `evidence`, `spin-live`, `spin-parse`, `verify-cli`, plus
`test/spin-corpus/**`.

**Stale processes found at takeover:** five hung `node --test` processes from
2026-12-02 (previous session): full suite, full suite with
`--test-timeout=60000`, and a narrowed `test/cli.test.ts --test-timeout=180000`
still running ~24 h later. Killed after recording. Conclusion: the prior
session's Windows-native suite runs never completed; timeouts did not help
(consistent with a blocking `spawnSync`, which `--test-timeout` cannot
interrupt).

Handoff product shape (from SKILL.md diff + code): a `verify`/`replay`
subcommand over `--engine coyote|spin|both|tla` with a combined report,
`result.json` (evidence format 1), `manifest.json`, `doctor`, exit codes
0/1/2/3/130/143. The Coyote adapter runs **existing** Coyote test projects
(build + `coyote rewrite` + `coyote test`); it does not find seams or generate
tests. The Spin adapter does `spin -a` → gcc `pan` → trail replay.

## Original skill contract (from pristine code, not docs)

Entrypoints: `scripts/statechart` (POSIX wrapper) and `scripts/statechart.ts`.
Two modes: TLA+ (SPEC.tla) and Lean 4 (FILE.lean THEOREM). TLA+ flow
(`scripts/run.ts check()`):

1. `readConfig` + `readChecks` — the .cfg drives rules (INVARIANT/PROPERTY/
   CHECK_DEADLOCK etc.).
2. `findTlc`: `TLA2TOOLS` + `JAVA` env, else mise installs pinned
   `http:tla2tools` **1.7.4** (sha256-pinned) + `java@temurin-25`.
3. SANY via `tla2sany.xml.XMLExporter` (module structure, actions, variables);
   SANY text errors are surfaced with line/col, never a stack trace.
4. `judge()`: TLC `-tool -workers 1 -fp 0 -lncheck final`; on a break, isolate
   the rule and rerun; later reruns bounded by `CONSTRAINT ChartBound` at
   RERUN_STATES = 100,000 distinct states → "not checked" rules; TLC exit
   classes: 0→0, 11/12/13→1, else→2.
5. ≤ CHART_STATES (500): TLC `ChartRun` with `-dump dot,actionlabels` → the
   **full explored state graph** (`frontends/dot.ts` parses states + edges),
   marks from `-tool` output (`ChartMark` invariant with a random tag),
   counterexample traces → `passes/annotate.ts` adds past-bound/dead-end/
   lasso annotations.
6. > 500 states: chart only draws **shortest bug paths** from counterexample
   traces; no chart.mmd at all when nothing breaks.
7. `compile()` → `chart.mmd` (Mermaid stateDiagram via view: state/step/
   group/colors/title; marks breaks/mayBreak; regions), `report.md`
   (rules broken/hold/not-checked, numbered shortest paths), `tlc.out`,
   `tlc-RULE.out` for off-chart bug paths.

**"Chart creation" = the explored state graph, projected through the view.**
Every layer (labels, marks, bug paths, dead ends, loops) is downstream of
TLC's exploration. Static structure (SANY) is used only for spec parsing, not
for the chart.

Fake-tool harness: `test/java.ts` is a `java` stand-in. `STATECHART_RECORD`
runs real TLC (via `STATECHART_JAVA`) and records per-config outputs
(`verdict-N.out/.exit`, `sany.out`, `ChartRun.out`, `graph.dot`);
`STATECHART_REPLAY` plays them back keyed by config name. The committed corpus
(`test/corpus/*/{sany.out,verdict-*.out,ChartRun.out,graph.dot,chart.mmd,
report.md}`) is therefore a **golden-output parity oracle recorded from real
TLC 1.7.4**.

- `corpus.test.ts` (needs `TLA2TOOLS` + real Java): re-runs the CLI with real
  TLC in record mode and asserts the committed `chart.mmd`/`report.md` are
  reproduced, exit codes match, and each claimed holds/breaks verdict matches
  an independent plain-TLC rerun (`test/tlc.ts agrees()`).
- `cli.test.ts` (no Java needed): replays the recorded corpus through the CLI
  and asserts the committed chart/report byte-for-byte, including a CRLF
  variant of every corpus case.

## Baseline runs

- **Attempt 1 (Windows native, pristine worktree, Node 26):** did not
  complete in ~25 min; many corpus CLI assertions failing before I stopped it;
  prior session's identical pattern (see stale processes). Windows-native is
  not the reference platform; recorded as environment friction, not suite
  truth.
- **Attempt 2 (Docker Linux, Node 22, bind-mounted worktree):** hung at 0%
  CPU. Cause was my own container flag (`--read-only` with no writable /tmp;
  the skill needs `mkdtemp`). Lesson: the skill's scratch dirs make
  `--read-only` containers require a `--tmpfs` mount — relevant to the V1
  hygiene flags.
- **Attempt 3 (in progress):** pristine tree via `git archive 398a438`
  (preserves committed modes, e.g. `test/java.ts` is 100755), extracted to a
  clean dir, bind-mounted; container with `--tmpfs /tmp`; `npm install
  --no-save ajv ajv-formats fast-check@4.5.3`; then the CI test command
  scoped to statechart. Result recorded below when complete.

## Session results (2026-12-03, later)

**The CRLF root cause.** `core.autocrlf=true` on this host poisons both
git worktrees and `git archive` output: shebang'd scripts get CRLF, and
baked into Linux containers every spawned script dies with
`env: 'node\r': No such file or directory` (exit 127) — which masqueraded
as a suite hang (the previous engineer's stale processes included a
narrowed `cli.test.ts` run that never finished). Fix: extract with
`git -c core.autocrlf=false -c core.eol=lf archive`. Two more container
facts measured: node:22-slim lacks `ps` (3 upstream signal tests read
pids with it) and a JRE-only image cannot run config-fuzz's
`java -cp jar ConfigOracle.java` (source-file mode needs the JDK).

**Suite parity, final numbers.**
- Docker baseline (Node-only + procps, LF-clean tree): **491 tests,
  403 pass, 0 fail, 88 skipped, exit 0.**
- Docker V1 (716 MB: node-slim + temurin **25-jdk** digest-pinned +
  tla2tools.jar checksum-pinned + procps, non-root, offline): **524
  tests, 506 pass, 0 fail, 18 skipped (lean), exit 0.** The executing
  set includes live-TLC corpus parity: TLC 1.7.4 inside the container
  reproduces the committed golden charts byte-for-byte and `agrees()`
  cross-checks every verdict with independent plain-TLC runs.
- Two clean V1 builds → 11/11 content layers byte-identical; image IDs
  differ only by config timestamps.

**V2 (prototypes/v2-chart-without-tlc/).** Definition read from code:
the chart is the *explored state graph* projected through the view.
Fragment evaluator + unmodified pristine pipeline over the 33-case
corpus: **20/33 charts byte-identical** (14 also reports), 9 diffs with
named causes (5 liveness lassos, 2 ACTION_CONSTRAINT nuances, 2
tie-breaks), 4 unsupported (quantified-data cliff ×2, TLC error
semantics, one operator). Honest conclusion: the picture survives
without TLC, the guarantee does not.

**V4 (prototypes/v4-spin/).** Reading (a) prototyped (TLA+ input kept).
DieHard differential: verdicts agree with the TLC goldens; both
counterexamples end at the puzzle solution. Measured translation losses:
successor-vs-sequential assignment (naive emission was silently wrong;
fixed with old-value snapshots; backward primed refs refused), no
ternary → if-fi, statement-granularity states (714 → 336 atomic → 144
hidden vs TLC's 16, claim-product, never numerically equal), DFS trail
56 steps vs TLC's shortest 6, and `pan -d` has no per-state values → the
TLC-style chart cannot be rebuilt from Spin evidence as-is. Spin corpus
sanity: 6/6 expected statuses reproduce (mutex-ltl needs per-claim
`pan -a -N <name>`).

**V3 (prototypes/v3-coyote/).** Advisor (Roslyn syntax-only) runs over
the fixture, Nito.AsyncEx (59 files), Foundatio (324 files) without
building them; 21-type hand-labeled sample: ready precision/recall
16/16 (circularity caveat documented; real misses: thread-based types
misfiled, n/a classes missing). Generator + mutants under Coyote 1.7.11
(rewritten assemblies): known bug caught; **3/3 mutants killed**; clean
target 0 bugs × 100 iterations (no false positives). Measured trap:
unrewritten assemblies produce spurious deadlock "bugs" — a hardening
item for the handoff's adapter. Not yet run: Stryker.NET (the 3 mutants
are hand-injected).

**Handoff defects found (fix list in implementation-plan.md §0).**
`COYOTE` env-only tool resolution broken; unrewritten-assembly runs not
detected; Spin plain runs silently check only the first claim; "finds no
bug" wording on violated properties; and the handoff's `pipeline.test.ts`
Windows path fix is upstream-worthy.

**Deliverables landed** under `prototypes/`: README (index),
baseline-report.md, capability-matrix.md, measurements.md,
decisions-for-operator.md, implementation-plan.md, journal.md (this
file), ADRs 0001–0005, and the four prototype directories with READMEs
(v1-docker with Dockerfile + LF-clean context, v2 with fidelity.md,
v3 with advisor/generator/mutants, v4 with translate.ts + diehard.pml +
toolchain/Dockerfile).

**Explicitly unverified:** syft SBOM and cosign signing (not run);
Stryker.NET full mutation score (not run; 3 hand-injected mutants
instead); a second labeled *service* repository (Foundatio is
service-side middleware, not a web service); Lean toolchain (all lean
live tests remain skipped everywhere); >100-iteration Coyote flakiness.
