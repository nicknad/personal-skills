---
name: dotnet-perfview-bench-windows
description: "Diagnose managed .NET CPU, GC, and allocation costs with PerfView and isolate small code-path questions with BenchmarkDotNet. Use on Windows when an end-to-end benchmark needs stack or allocation evidence before a code change."
disable-model-invocation: true
---

# Profile .NET apps on Windows

Use this skill as a diagnostic add-on to the project's end-to-end benchmark. It does not replace that benchmark. Read `benchmark-checklist` before turning a diagnostic run into a performance claim.

## Terms

- **ETW capture**: the `.etl` or `.etl.zip` file produced by PerfView. Keep the raw capture as an artifact and do not paste it into a model prompt.
- **Diagnostic run**: a run executed under PerfView. Profilers slow the work, so never use this run as the reported measurement.
- **Trial**: one repetition in a benchmark. Use at least 5 alternating trials per side for an A/B claim.
- **Microbenchmark**: a BenchmarkDotNet project that isolates one code path. Use it only after an end-to-end run identifies that path as relevant.

## Preflight

Run these checks before any diagnostic run:

1. Read the project's benchmark docs and existing harness. Reuse the harness for end-to-end numbers. Use this skill only for the missing stack or allocation answer.
2. Write the claim and acceptance condition before collecting data. Name the observed limiter and the expected change.
3. Record the SDK and runtime versions (`dotnet --info`), Release configuration, logical core count, and current host load. Check whether another process is competing for CPU.
4. Check that PerfView is installed:
   ```powershell
   $perfView = 'C:\Tools\PerfView\PerfView.exe'
   if (-not (Test-Path -LiteralPath $perfView)) {
       throw "PerfView not found at $perfView"
   }
   ```
5. Check elevation. ETW collection can require an elevated shell. Do not auto-elevate. If elevation or ETW collection is not approved, stop at this checkpoint and ask the user.

   ```powershell
   $isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).
       IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
   "PerfView exists: $((Test-Path $perfView)); elevated: $isAdmin"
   ```

## BenchmarkDotNet microbenchmark setup

Use BenchmarkDotNet only for a microbenchmark of a named helper. Do not use it as the primary measurement for a full exporter, database, or file pipeline.

1. Match the target framework to the project. Check `dotnet --list-sdks` and do not create a project for a runtime that is not installed.
2. Pin the package version and reference the project explicitly:
   ```powershell
   $area = 'Normalizer'
   $project = "benchmarks/$area.Benchmarks"
   $tfm = 'net11.0'
   $benchmarkVersion = '<PINNED_VERSION>'
   dotnet new console -n "$area.Benchmarks" -o $project --framework $tfm
   dotnet add "$project/$area.Benchmarks.csproj" package BenchmarkDotNet --version $benchmarkVersion
   dotnet add "$project/$area.Benchmarks.csproj" reference src/<TargetLib>/<TargetLib>.csproj
   ```
3. Add the entry point:
   ```csharp
   using BenchmarkDotNet.Running;

   BenchmarkSwitcher.FromAssembly(typeof(Program).Assembly).Run(args);
   ```
4. Add a baseline and candidate method. Keep setup in `[GlobalSetup]`, mark the baseline with `Baseline = true`, add `[MemoryDiagnoser]`, and consume or return results:
   ```csharp
   using BenchmarkDotNet.Attributes;
   using BenchmarkDotNet.Engines;

   [MemoryDiagnoser]
   public class NormalizerBenchmarks
   {
       private object? _state;

       [GlobalSetup]
       public void Setup() => _state = CreateInput();

       [Benchmark(Baseline = true)]
       public int Current() => CurrentPath(_state!);

       [Benchmark]
       public int Candidate() => CandidatePath(_state!);
   }
   ```
5. Run in Release mode:
   ```powershell
   dotnet run -c Release --project "$project/" -- --filter "*NormalizerBenchmarks*"
   ```
   Check that `BenchmarkDotNet.Artifacts/results/` contains the expected benchmark names, the allocation columns from `[MemoryDiagnoser]`, and no errors or `NA` values. Zero allocation is a valid result. Check that the timed region consumes the computed result.

## PerfView capture workflow

1. Create the artifact directory and use a unique capture path:
   ```powershell
   $traceDir = 'artifacts\perfview'
   New-Item -ItemType Directory -Force -Path $traceDir | Out-Null
   ```
2. Use only the capture command verified against the installed PerfView version. Save the exact PerfView version, command, log path, and capture path with the artifact. Do not add unverified switches.
3. Prefer a short-lived workload that runs the target code path and exits. For a long-running load test, scope the capture to the target process when the installed PerfView version supports it.
4. Check the capture before reading it:
   - the expected `.etl` or `.etl.zip` file exists and is non-empty.
   - the log reports a completed collection with no ETW session conflict.
   - the target process and an expected sample or event count are present.

   If the check fails, discard the capture and fix the command. A non-empty file alone does not show that the workload was captured.
5. If an ETW session is left active, use `abort` only for a session this skill started and only after checking that no other session belongs to it. Record the cleanup command and result.
6. Keep raw captures out of git:
   ```gitignore
   artifacts/perfview/
   BenchmarkDotNet.Artifacts/
   *.etl
   *.etl.zip
   ```

## PerfView triage rules

- Never use a diagnostic run as the performance result. Collect the reported number without PerfView, using the project's harness.
- Extract a summary before showing evidence: top managed and framework stacks, GC pauses, allocation types, and native frames.
- Check symbols before drawing a conclusion. Flag unresolved frames as unresolved. Managed symbols need the matching `.pdb`. Native DuckDB or C++ costs need matching native symbols. If they are absent, report that the capture cannot attribute native frames and use a targeted probe instead.
- Check the measurement script and workload scope. A system-wide capture can include unrelated processes. Attach the capture to the known workload or filter it before comparison.
- Report the limiter and its share of total time. If the managed slice is below 10% of end-to-end time, do not propose a managed-only change as a major win.
- For a microbenchmark result, run the full end-to-end path next. A helper that is 2x faster but takes 1% of the path yields at most about 1% end-to-end improvement.

## Evidence and checkpoints

- A diagnostic artifact is not proof of a speedup. Keep it with the command, PerfView version, capture scope, and extracted summary.
- Stop and ask the user before elevated collection, a system-wide ETW capture, a new package dependency, or a production code change. Those are decisions for the user, not automatic follow-ups.
- Do not declare a performance improvement from a microbenchmark alone. Require alternating A/B trials on the real harness, correct outputs, zero unexpected failures, and the acceptance condition written before the run.
