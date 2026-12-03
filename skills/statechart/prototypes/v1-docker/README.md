# Version 1 prototype — the original skill in a container

The pristine upstream statechart (commit 398a438) plus pinned Node 22,
Temurin 25 **JDK**, tla2tools 1.7.4, and procps, in one image. No host
Java, no mise, no network at run time.

## Build and run the parity proof

```sh
cd pstack/skills/statechart/prototypes/v1-docker
docker build -t statechart-v1:prototype .

# The upstream test suite, offline, read-only, non-root:
docker run --rm --init --network none --read-only --cap-drop=ALL \
  --pids-limit 128 --tmpfs /tmp:size=2g statechart-v1:prototype
```

Observed (2026-12-03): **524 tests, 506 pass, 0 fail, 18 skipped
(lean live tests only), exit 0.** The executing set includes the
live-TLC corpus runs — TLC 1.7.4 inside the container reproduces the
committed golden charts byte-for-byte.

One spec end-to-end:

```sh
docker run --rm --init --network none --tmpfs /tmp:size=2g \
  -v <scratch>:/out statechart-v1:prototype sh -c \
  'node --disable-warning=ExperimentalWarning \
   pstack/skills/statechart/scripts/statechart.ts \
   pstack/skills/statechart/scripts/test/corpus/DieHard/DieHard.tla \
   --out /out/run && cat /out/run/chart.mmd'
```

## Why the JDK and procps (both measured)

- temurin:25-**jre** (620 MB) fails one upstream test: config-fuzz runs
  `java -cp <jar> ConfigOracle.java` in source-file mode, which needs the
  compiler. The JDK variant (716 MB) passes unchanged.
- node:22-bookworm-**slim** lacks `ps`; three signal tests read the
  worker's parent pid with it. procps is ~1 MB.

## Reproducibility

Everything is digest- or checksum-pinned: node:22-slim
(`be979e55…`), temurin:25-jdk (`eb239215…`), and the skill's own tla2tools
pin (`sha256:936a2620…`, copied from `run.ts`). Two clean builds of this
context produced byte-identical content layers (11/11); image IDs differ
only by config timestamps — pin the canonical image digest for
distribution.

The build context tree must come from a `git -c core.autocrlf=false
-c core.eol=lf archive` of 398a438 (a Windows-default archive poisons
shebangs; see baseline-report.md). This directory already contains the
LF-clean tree (`pstack/`).

## Container hygiene (measured)

`--read-only` requires `--tmpfs /tmp`: the skill writes scratch dirs to
the temp dir. `--init`, non-root user, `--cap-drop=ALL`, `--pids-limit`
128, and `--network none` all verified compatible with the full suite
(once the tmpfs is added).

## What V1 does not claim

Coyote, Spin, or Lean support; anything beyond the original product; a
distribution pipeline (SBOM + cosign signing remain open work — noted in
measurements.md).
