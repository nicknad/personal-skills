# Baseline report — pristine upstream statechart (commit 398a438)

Everything below was executed in this session. Exact commands and the
observed results. "Unverified" is marked explicitly; nothing else is
inferred.

## 1. Reconstructing the pristine tree

```sh
# The local clone is shallow (depth 1) of https://github.com/cursor/plugins.
git -C C:\Users\<you>\repos\cursor-plugins fetch origin main --depth=100
git -C C:\Users\<you>\repos\cursor-plugins diff --stat 398a438 origin/main -- pstack/skills/statechart
# => empty: the skill is byte-identical to current upstream main (ee0b0d8).
git -C C:\Users\<you>\repos\cursor-plugins worktree add C:\Users\<you>\repos\statechart-baseline 398a438
```

**Windows line-ending trap (cost the most time in this session):**
`core.autocrlf=true` on this host converts shebang'd scripts to CRLF in
both worktrees and `git archive` output. Baked into a Linux container,
every spawned script dies with `env: 'node\r': No such file or directory`
(exit 127), which masquerades as a test hang. The pristine tree must be
produced with:

```sh
git -c core.autocrlf=false -c core.eol=lf archive --format=tar -o baseline-lf.tar 398a438
tar -xf baseline-lf.tar -C baseline-clean   # 2402 files, 0 CR bytes in java.ts
```

The handoff's own uncommitted tree was left untouched throughout; all
prototyping happened under `pstack/skills/statechart/prototypes/`.

## 2. The behavioral contract (read from code, not docs)

- `scripts/statechart.ts` CLI: TLA+ mode (`SPEC.tla --config --view --out`)
  and Lean mode (`FILE.lean THEOREM --view --tactics --out`); verify/replay/
  doctor subcommands exist only in the handoff tree, not upstream.
- `run.ts check()`: SANY XML parse → `judge()` runs pinned TLC
  (`-tool -workers 1 -fp 0 -lncheck final`), isolates broken rules, reruns
  bounded by `CONSTRAINT ChartBound` at 100k states → holds / broken /
  not-checked verdicts; TLC exit classes 0→0, 11/12/13→1, else→2.
- ≤500 states: `ChartRun` TLC with `-dump dot,actionlabels` → the full
  explored graph; marks from the tagged `ChartMark` invariant; bug paths
  grafted from counterexample traces (`addPast`), dead ends, ACTION_
  CONSTRAINT-excluded steps checked but not explored.
- `compile()` (unchanged by any prototype here) → `chart.mmd`,
  `report.md`, `tlc.out`, `tlc-RULE.out`.
- Fake-tool harness: `test/java.ts` + `STATECHART_RECORD`/`REPLAY`; the
  committed corpus is a **golden-output oracle recorded from real TLC
  1.7.4 / Temurin 25** (`TLC2 Version 2.19 of 08 August 2024`).

## 3. Executing the upstream suite (the reference runs)

Node-only baseline image (adds procps: upstream signal tests call `ps`):

```sh
docker build -t statechart-baseline:398a438 <baseline-clean with Dockerfile>
docker run --rm --init statechart-baseline:398a438 sh -c \
  'cd /work && node --disable-warning=ExperimentalWarning \
   --test pstack/skills/statechart/scripts/test/*.test.ts'
```

**Observed: 491 tests, 403 pass, 0 fail, 88 skipped (live-TLC + lean),
SUITE_EXIT=0.** The 88 skips are `TLA2TOOLS`-gated corpus live runs and
lean live runs.

V1 parity image (`prototypes/v1-docker/Dockerfile`: node:22-slim +
temurin **25-jdk** digest-pinned + `tla2tools.jar` sha256
`936a2620…` + procps, non-root, `TLA2TOOLS` baked in):

```sh
docker run --rm --init -v <out>:/results statechart-v1:prototype sh -c \
  'cd /work && node --disable-warning=ExperimentalWarning \
   --test pstack/skills/statechart/scripts/test/*.test.ts'
```

**Observed: 524 tests, 506 pass, 0 fail, 18 skipped (lean live only),
SUITE_EXIT=0, offline** (`--network none` works with `--tmpfs /tmp`).
The +33 executing tests are the live-TLC corpus parity runs: TLC inside
the container reproduces the committed golden `chart.mmd`/`report.md`
byte-for-byte and `agrees()` cross-checks every verdict against an
independent plain-TLC run.

Failures encountered on the way, all environmental and root-caused:
- CRLF shebangs (above): 77 cli failures / apparent hang.
- slim image lacks `ps`: 3 signal-test failures (tests 128/135/136).
- JRE-only image: config-fuzz's `java -cp jar ConfigOracle.java`
  source-file mode needs the JDK compiler → EPIPE failure. This is why
  V1 carries a JDK (+96 MB).

**Reproducibility**: two clean builds of the same V1 context produced
**identical content layers** (11/11 layer digests equal; image IDs differ
only by config timestamps).

## 4. Handoff-tree observations (evidence, verified not assumed)

- `statechart verify --engine coyote` end-to-end on the host works: it
  builds the fixture, rewrites assemblies, runs 200 controlled iterations,
  finds the known uncommitted-publish bug, exits 1, and preserves
  `trace.json`. Two defects found: the documented `COYOTE` env var alone
  never resolves the tool (discovery only probes PATH names), and the
  report prints "finds no bug" wording under a violated property.
- Its `spin` adapter protocol reproduces all 6 spin-corpus expected
  statuses, but `mutex-ltl` needs per-claim selection
  (`pan -a -N EventuallyBothCritical`); a plain run silently checks only
  the first (safety) claim.
- The previous session's stale hung `node --test` processes (from
  2026-12-02, including a narrowed `cli.test.ts` run with a 180 s
  timeout) were still running at takeover; killed after recording. They
  match the CRLF/`ps`/slow-npm-install effects above — no suite-level
  hang exists once the environment is right.
- Unverified items: SBOM (syft) and image signing (cosign) were not run;
  Stryker.NET mutation testing was not run (V3 used 3 hand-injected
  mutants); lean live tests remain skipped everywhere (no Lean toolchain
  was installed); a second real *service* repo beyond Foundatio was not
  labeled (Foundatio is messaging/service-side middleware, not a web
  service).
