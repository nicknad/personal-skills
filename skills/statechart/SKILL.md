---
name: statechart
description: "Shared base for the statechart skills: the CLI, evidence tree, exit codes, doctor, replay, and chart rendering. Route TLA+ to statechart-tla, Lean 4 to statechart-lean, .NET concurrency to statechart-coyote, and Promela to statechart-spin. Use for @statechart."
disable-model-invocation: true
---

# Statechart

One CLI and one evidence contract, split across four engine skills. This base owns the shared mechanics: running the tool, the output tree, exit codes, replay, and rendering. Load the engine skill for the workflow.

## Route

| You have | Load | Engine |
|---|---|---|
| A `.tla` spec and a `.cfg` | `statechart-tla` | TLC |
| A `.lean` file and a theorem | `statechart-lean` | Lean 4 |
| A `.NET` project with a `[Test]` method | `statechart-coyote` | Coyote |
| A Promela `.pml` model | `statechart-spin` | Spin |
| One feature checked by two concurrency engines | `statechart-coyote` and `statechart-spin` | two runs; `verify --engine both` only on the host fallback |

TLA+ stays an explicitly selected `--engine tla`. Lean is its own mode, not a concurrency engine, because a proof audit is not a concurrency run.

## Where it runs

| Engine | Primary execution | Image |
|---|---|---|
| TLA+ / TLC | Docker | `statechart-tla:1.7.4` |
| Lean 4 | Docker | `statechart-lean:4.34.1` |
| Spin | Docker | `statechart-spin:6.5.2` |
| Coyote | Windows host | none |

TLA+, Lean, and Spin run in their toolchain image. The image carries Node and the engine; the skill directory is mounted read-only at `/skill`, and the directory holding your inputs is mounted at `/work`. Use `<skill dir>/docker/run.ps1` on Windows or `<skill dir>/docker/run.sh` elsewhere. Build the images once per machine with the commands in `docker/README.md`.

Coyote runs on the Windows host, not in Docker, because it builds your .NET project with the host SDK and invokes the host `coyote` CLI. Do not use the images for Coyote.

Host toolchains remain a fallback when Docker is unavailable. `references/engines.md` lists both paths.

## Run

`scripts/statechart.ts` needs Node 22.18 to 22.x, Node 23.6 or later, Bun 1.1.5 or later, or Deno 2.0 or later. In the primary setup, the Docker images supply Node for TLA+, Lean, and Spin; the Windows host supplies Node for Coyote. The first positional argument picks TLA+, Lean 4, or a subcommand. `--out DIR` must be new or empty in every mode.

In this split the command lives in the `statechart` base skill's `scripts/` folder, not in the engine skill. Engine skills point here.

## Verify and replay

The `verify` subcommand runs one or two concurrency engines against inputs you point it at, and reports one combined verdict.

In the primary setup the engines run in different places. Coyote runs on the Windows host; Spin and TLA+ run in their images. Run each command in its own environment:

```powershell
# Coyote, on the Windows host:
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts verify --engine coyote `
  --project src\MyService.Tests\MyService.Tests.csproj `
  --test FullyQualifiedNameSuffix [--iterations N] [--out DIR]

# Spin, in the Spin image:
<skill dir>\docker\run.ps1 -Engine spin verify --engine spin `
  --model verification/cache-db-race.pml [--max-depth N] [--memory MB] [--out DIR]

# TLA+, in the TLA+ image, when you want the evidence JSON too:
<skill dir>\docker\run.ps1 -Engine tla verify --engine tla `
  --spec verification/cache-db.tla [--config FILE] [--view FILE] [--out DIR]

# Replay a preserved counterexample, deterministically:
<skill dir>\docker\run.ps1 -Engine spin replay --engine spin `
  --model verification/cache-db-race.pml --trace <out>/spin/counterexample.trail
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts replay --engine coyote `
  --project src\MyService.Tests\MyService.Tests.csproj `
  --test FullyQualifiedNameSuffix --trace <out>\coyote\trace.json

# Report readiness inside an image, or on the host for Coyote:
<skill dir>\docker\run.ps1 -Engine spin doctor --engine spin
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts doctor --engine coyote
```

On macOS or Linux, use `<skill dir>/docker/run.sh`. Arguments passed to a Docker engine are container paths, so use `/` separators even on Windows; only the Coyote host commands use Windows paths.

`--engine both` runs Coyote and Spin in one process, so both need to be in the same environment. In the primary split, run the two commands separately and compare the two reports. Use `--engine both` only on the host fallback when both host toolchains are installed.

## Evidence tree

Each engine writes its own raw artifacts, its counterexample, and its assumptions under `--out` (default `statechart-output`), plus `report.md`, `result.json` (the normalized evidence, format version 1), `manifest.json` with the input hashes, and Mermaid charts. Only the engines that ran get folders.

`references/evidence.md` documents the tree and the contract; `references/engines.md` lists every profile and both execution paths. `example/cache-db-race/` is a complete worked example: two .NET workers, a versioned row, a cache entry, and the same four properties checked by both engines.

## Exit codes

Exit codes for verify and replay: 0 every selected check completed, 1 a counterexample was found, 2 a configuration or tool error, 3 a check stopped at a budget, 130 or 143 on SIGINT or SIGTERM. An incomplete check is never reported as verified: a Coyote pass means systematic testing within `--iterations` (default 100), a Spin pass means exhaustive over the finite model as written, and the report says which budget stopped which engine. When the engines disagree, the report keeps each engine's verdict and assumptions side by side instead of merging them.

## Show the chart

Render charts with Pele per `references/render.md` when the operator asks for an image or a chart is too large to read as text. Do not use another renderer unless the operator asks for it.

## Hand off

Give the operator each chart, its Mermaid text, and the command to regenerate the files into a new `--out` folder. The engine skill gives the engine-specific reading.

## References

- `references/evidence.md`: output tree, result.json, and manifest contract.
- `references/engines.md`: toolchain profiles and `doctor`.
- `references/render.md`: rendering charts with Pele.
- `references/decisions.md`: the shipped shape, the rejected prototype directions, and where the evidence lives in git history.
- `docker/README.md`: build the TLA+, Spin, and Lean images and run their engines.
- `example/cache-db-race/`: the shared two-engine example.
