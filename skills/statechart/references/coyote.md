# Coyote: systematically testing the .NET implementation

Coyote (https://microsoft.github.io/coyote/) runs a test method many times
under a controlled scheduler, each iteration exploring a different
interleaving of the asynchronous operations it controls. It finds races that
a plain unit test almost never trips, and it records a deterministic schedule
for every bug it finds.

## What the skill does with your project

```sh
statechart verify --engine coyote \
  --project src/MyService.Tests/MyService.Tests.csproj \
  --test FullyQualifiedNameSuffix
```

1. Builds the project with `dotnet build --artifacts-path`, so the build
   outputs land in the skill's scratch folder, not beside your sources. On an
   SDK without `--artifacts-path`, MSBuild writes its `bin` and `obj` folders
   into the project directory; the adapter says so in the log when that
   happens, and it still never edits a source, project, or lock file.
2. Copies the build output to a scratch folder and rewrites that copy with
   `coyote rewrite`, using the rewriting configuration in the scratch folder.
   Rewriting changes the compiled IL of the copy, not your sources and not
   your original binaries. The rewrite list is the test assembly plus every
   `ProjectReference` of its project.
3. Runs `coyote test` on the rewritten assembly with the requested method,
   iteration budget, and timeout.
4. Preserves the raw report, the deterministic schedule (`coyote/trace.json`),
   and the reproduction info (`coyote/reproduction-info.json`), and replays
   the schedule on demand with `statechart replay`.

`--test` is a method-name suffix, matching Coyote's own `--method` flag. When
the assembly declares several `[Test]` methods and `--test` is absent, the
run stops with a configuration error that lists the candidates; name one and
run again.

## What a test method must look like

Coyote needs a static test method annotated with
`Microsoft.Coyote.SystematicTesting.Test`:

```csharp
[Test]
public static async Task CacheNeverAheadOfDatabase()
{
    var db = new InMemoryDb();       // controlled double
    var cache = new RecordingCache();
    var service = new FaultyWorkerService(db, cache);

    Task first = Task.Run(() => service.HandleRequestAsync("a"));
    Task second = Task.Run(() => service.HandleRequestAsync("b"));
    await Task.WhenAll(first, second);

    if (cache holds an entry that never committed)
        throw new Exception("...");   // a thrown exception is the bug report
}
```

Concurrent work starts with `Task.Run`, and every seam that stands for I/O
awaits `Task.Yield()`. The yield is the scheduling point the controlled
runtime uses to interleave workers where a real database or cache would do
network I/O. Without such seams the method runs synchronously and Coyote has
nothing to interleave.

## What Coyote controls, and what it does not

Coyote does not enumerate every CLR interleaving. Within its budget it
explores scheduling decisions of the rewritten assemblies, and it reports
uncontrolled concurrency when a call escapes its control. Treat the
verdicts accordingly:

- A clean run means no bug was found within the `--iterations` budget and the
  strategies Coyote tried, not a proof.
- Unrewritten dependencies run atomically (partially-controlled exploration):
  their internal interleavings are not explored.
- Coyote explores sequentially consistent schedules; memory-ordering effects
  are out of scope.
- Database and cache doubles prove your code drives the seams correctly.
  They prove nothing about the isolation semantics of a real database or the
  eviction behavior of a real cache; that needs integration tests or a model
  that adds those failure modes.

## Reproducing a failure

```sh
statechart replay --engine coyote \
  --project src/MyService.Tests/MyService.Tests.csproj \
  --test FullyQualifiedNameSuffix \
  --trace statechart-output/coyote/trace.json
```

The replay rebuilds the project and replays the preserved schedule step by
step, so it exercises exactly one interleaving: the one that failed. Exit
code 1 means the counterexample reproduced. If the code changed since the
run, the schedule may no longer fit, and the replay says so.

The raw schedule is JSON (Coyote's own `.trace` format), so the same file
also works with `coyote replay` directly, under the `.trace` name the skill
restores for it in the scratch folder.
