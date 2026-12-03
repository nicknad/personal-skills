---
name: statechart
description: "Shared base for the statechart skills: the CLI, evidence tree, exit codes, doctor, replay, and chart rendering. Route TLA+ to statechart-tla, Lean 4 to statechart-lean, .NET concurrency to statechart-coyote, and Promela to statechart-spin. Use for /statechart."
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
| One feature checked by two concurrency engines | `statechart-coyote` and `statechart-spin` | `verify --engine both` |

TLA+ stays an explicitly selected `--engine tla`. Lean is its own mode, not a concurrency engine, because a proof audit is not a concurrency run.

## Run

`scripts/statechart` runs `scripts/statechart.ts` with Node 22.18 to 22.x, Node 23.6 or later, Bun 1.1.5 or later, or Deno 2.0 or later. On native Windows, run `node --disable-warning=ExperimentalWarning <skill dir>/scripts/statechart.ts` with Node 22.18 to 22.x, or Node 23.6 or later. The first positional argument picks TLA+, Lean 4, or a subcommand. `--out DIR` must be new or empty in every mode.

In this split the command lives in the `statechart` base skill's `scripts/` folder, not in the engine skill. Engine skills point here.

## Verify and replay

The `verify` subcommand runs one or two concurrency engines against inputs you point it at, and reports one combined verdict. `--engine both` means Coyote and Spin.

```sh
# The .NET implementation, systematically tested under Coyote's scheduler:
<skill dir>/scripts/statechart verify --engine coyote \
  --project src/MyService.Tests/MyService.Tests.csproj \
  --test FullyQualifiedNameSuffix [--iterations N] [--out DIR]

# The abstract protocol, exhaustively checked by Spin:
<skill dir>/scripts/statechart verify --engine spin \
  --model verification/cache-db-race.pml [--max-depth N] [--memory MB] [--out DIR]

# Both engines, independently, with a combined report:
<skill dir>/scripts/statechart verify --engine both \
  --project src/MyService.Tests/MyService.Tests.csproj \
  --test FullyQualifiedNameSuffix \
  --model verification/cache-db-race.pml [--out DIR]

# TLC through the new output tree, when you want the evidence JSON too:
<skill dir>/scripts/statechart verify --engine tla \
  --spec verification/cache-db.tla [--config FILE] [--view FILE] [--out DIR]

# Replay a preserved counterexample, deterministically:
<skill dir>/scripts/statechart replay --engine spin \
  --model verification/cache-db-race.pml --trace <out>/spin/counterexample.trail
<skill dir>/scripts/statechart replay --engine coyote \
  --project src/MyService.Tests/MyService.Tests.csproj \
  --test FullyQualifiedNameSuffix --trace <out>/coyote/trace.json

# Report which engines are installed and what is missing:
<skill dir>/scripts/statechart doctor [--engine coyote|spin|tla|lean]
```

## Evidence tree

Each engine writes its own raw artifacts, its counterexample, and its assumptions under `--out` (default `statechart-output`), plus `report.md`, `result.json` (the normalized evidence, format version 1), `manifest.json` with the input hashes, and Mermaid charts. Only the engines that ran get folders.

`references/evidence.md` documents the tree and the contract; `references/engines.md` lists every profile and how to install it. `example/cache-db-race/` is a complete worked example: two .NET workers, a versioned row, a cache entry, and the same four properties checked by both engines.

## Exit codes

Exit codes for verify and replay: 0 every selected check completed, 1 a counterexample was found, 2 a configuration or tool error, 3 a check stopped at a budget, 130 or 143 on SIGINT or SIGTERM. An incomplete check is never reported as verified: a Coyote pass means systematic testing within `--iterations` (default 100), a Spin pass means exhaustive over the finite model as written, and the report says which budget stopped which engine. When the engines disagree, the report keeps each engine's verdict and assumptions side by side instead of merging them.

## Show the chart

Render charts with Pele per `references/render.md` when the operator asks for an image or a chart is too large to read as text. Do not use another renderer unless the operator asks for it.

## Hand off

Give the operator each chart, its Mermaid text, and the command to regenerate the files into a new `--out` folder. The engine skill gives the engine-specific reading.

## References

- `references/evidence.md` — output tree, result.json, and manifest contract.
- `references/engines.md` — toolchain profiles and `doctor`.
- `references/render.md` — rendering charts with Pele.
- `example/cache-db-race/` — the shared two-engine example.
- `prototypes/` — the measured research trail. Evidence only; never load it to do a task.
