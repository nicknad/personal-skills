---
name: statechart-coyote
description: "Systematically test a .NET implementation under Coyote's controlled scheduler and replay the failing schedule. Load after the statechart base skill. Use for .NET concurrency verification with Coyote."
disable-model-invocation: false
---

# Statechart: Coyote

Systematically tests a .NET implementation by exploring scheduling decisions. The CLI, evidence tree, exit codes, replay mechanics, and rendering rules are in the `statechart` base skill. `<skill dir>` below is that base skill's directory.

## Where it runs

Primary execution is the Windows host. Do not run this engine in Docker. The run builds your .NET test project with the host SDK and invokes the host `coyote` CLI; a container would not see the host SDK or the project's NuGet state.

The host needs Node 22.18 to 22.x or Node 23.6 or later, the .NET SDK 8 or later, and the Coyote CLI. Put the CLI's tool directory on `PATH`.

## Run

Run from the repository that holds the test project:

```powershell
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts verify --engine coyote `
  --project src\MyService.Tests\MyService.Tests.csproj `
  --test FullyQualifiedNameSuffix [--iterations N] [--out DIR]
```

Host fallback on macOS or Linux: use the same command with `/` separators and `<skill dir>/scripts/statechart.ts`.

- `--test` is a method-name suffix, matching Coyote's own `--method` flag. When the assembly declares several `[Test]` methods and `--test` is absent, the run stops with a configuration error that lists the candidates; name one and run again.
- `--iterations` defaults to 100. A clean run is systematic testing within that budget, not a proof.

The Coyote path builds the target project with `--artifacts-path` into the skill's scratch folder and rewrites a copy of the built assemblies; it never edits a source, project, or lock file. A missing toolchain is a clear tool error with install instructions, and `doctor` reports readiness without installing anything.

## What the test must look like

Coyote needs a static test method annotated with `Microsoft.Coyote.SystematicTesting.Test`. Concurrent work starts with `Task.Run`, and every seam that stands for I/O awaits `Task.Yield()`. The yield is the scheduling point the controlled runtime uses to interleave workers where a real database or cache would do network I/O. Without such seams the method runs synchronously and Coyote has nothing to interleave.

A thrown exception is the bug report. A complete, compiling example is in `references/coyote.md` and `../statechart/example/cache-db-race/`.

## What it controls, and what it does not

Coyote does not enumerate every CLR interleaving. Within its budget it explores scheduling decisions of the rewritten assemblies, and it reports uncontrolled concurrency when a call escapes its control. Treat the verdicts accordingly:

- A clean run means no bug was found within the `--iterations` budget and the strategies Coyote tried, not a proof.
- Unrewritten dependencies run atomically (partially-controlled exploration): their internal interleavings are not explored.
- Coyote explores sequentially consistent schedules; memory-ordering effects are out of scope.
- Database and cache doubles prove your code drives the seams correctly. They prove nothing about the isolation semantics of a real database or the eviction behavior of a real cache; that needs integration tests or a model that adds those failure modes.

## Replay a failure

```powershell
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts replay --engine coyote `
  --project src\MyService.Tests\MyService.Tests.csproj `
  --test FullyQualifiedNameSuffix `
  --trace statechart-output\coyote\trace.json
```

Check host readiness with:

```powershell
node --disable-warning=ExperimentalWarning <skill dir>\scripts\statechart.ts doctor --engine coyote
```

The replay rebuilds the project and replays the preserved schedule step by step, so it exercises exactly one interleaving: the one that failed. Exit code 1 means the counterexample reproduced. If the code changed since the run, the schedule may no longer fit, and the replay says so.

The raw schedule is JSON (Coyote's own `.trace` format), so the same file also works with `coyote replay` directly, under the `.trace` name the skill restores for it in the scratch folder.

## Hand off

Give the operator the combined report, the Coyote verdict, the preserved `coyote/trace.json`, and the replay command. State the iteration budget and everything the run did not control.

## References

- `references/coyote.md`: what the engine does, the test shape, the trace format.
- `../statechart/references/evidence.md`
- `../statechart/references/engines.md`
- `../statechart/references/render.md`
- `../statechart/example/cache-db-race/`
