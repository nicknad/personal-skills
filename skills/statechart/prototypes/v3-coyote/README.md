# Version 3 prototype — Coyote advisor + test generator

Two products, one seam: the advisor reads code and says what Coyote can
test; the generator turns a seam descriptor into a complete `[Test]`
class; Coyote runs it and the numbers land in measurements.md.

## Product 1: the advisor (Roslyn, syntax-only)

```sh
cd pstack/skills/statechart/prototypes/v3-coyote/advisor
dotnet build Advisor.csproj --artifacts-path <scratch> -nr:false
dotnet <scratch>/bin/Advisor/debug/coyote-advisor.dll <repo-or-file> [--out report.json]
```

Syntax-only on purpose: it runs over any repository — including ones that
cannot build on this machine — which is the point of "can I test this?".
Classifications (the same rules are the hand-labeling guide, in
Program.cs):

- `coyote-ready` — async/await driven, no locks/threads/timers; Coyote's
  rewrite controls it (Task.Run included).
- `needs-seam` — mixes async with lock/Monitor, blocking I/O, or exposes
  sync entries: testable behind controlled doubles or after refactoring.
- `not-testable-as-is` — raw threads, System.Threading.Timer, P/Invoke.

Measured: over the cache-db-race fixture, Nito.AsyncEx (59 files), and
Foundatio (324 files) without building any of them; on a 21-type
hand-labeled product-code sample, ready-class precision/recall 16/16,
with the honest caveat that the labels read the same surface properties
the advisor reads, and the true disagreements documented (thread-based
types misfiled; records/interfaces/builders/test-files need an n/a class).

## Product 2: the generator

```sh
node --disable-warning=ExperimentalWarning \
  prototypes/v3-coyote/generate.ts descriptor.json
# descriptor: { out, namespace, testClass, target, workers, assertions: ["P1","P2"] }
```

Emits a complete `[Test]` class driving the target with N concurrent
workers against the fixture doubles and asserting the documented
properties (P1 no version regression, P2 nothing uncommitted published,
P3 no lost accepted commit, P4 no duplicate commit). The mutants in
`mutants/` are three small, realistic bugs (ignore optimistic-reject,
drop the critical section, stale publish) plus the fixture's known-bug
worker.

## Run the measurement

```sh
$env:DOTNET_ROLL_FORWARD='Major'   # coyote 1.7.11 on .NET SDK 11
$env:PATH = "C:\Users\<you>\.coyote-tool;" + $env:PATH
dotnet build mutants/CacheDbRace.Mutants.csproj --artifacts-path <scratch> -nr:false
coyote rewrite <scratch>/bin/CacheDbRace.Mutants/debug/CacheDbRace.dll
coyote rewrite <scratch>/bin/CacheDbRace.Mutants/debug/CacheDbRace.Mutants.dll
foreach t in ...: coyote test <...>/CacheDbRace.Mutants.dll --method <Target>_<P> --iterations 100
```

Observed: known bug caught by both assertions; **3/3 mutants killed**
(the P2 assertion on the no-lock mutant correctly stays silent — that
mutant preserves P2); clean target: **0 bugs in 100 iterations × 2
assertions** (no false positives).

**The operational trap this prototype exists to catch**: running an
**unrewritten** assembly yields a spurious deadlock "bug" on iteration
1 (observed on the clean target). Every generated-test runner must fail
loudly on Coyote's "Assembly is not rewritten for testing" warning. This
is also a hardening item for the handoff's `adapters/coyote/run.ts`.

## What this does not claim

- A Stryker.NET mutation score (the 3 mutants are hand-injected;
  full Stryker is the first follow-up measurement).
- That `needs-seam` means untestable (it means: refactor or double first).
- That a clean 100-iteration run proves absence of bugs beyond the
  budget; the doubles are the trust boundary, as the fixture's README
  says.
