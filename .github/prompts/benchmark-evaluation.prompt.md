---
name: benchmark-evaluation
description: Evaluate a benchmark or performance claim with evidence about tuning, errors, repeatability, limits, and the limiter.
argument-hint: "[change, benchmark command, or reported measurement]"
agent: agent
---

Read and follow the canonical [`benchmark-checklist`](../../skills/benchmark-checklist/SKILL.md) and [`principle-explain-the-number`](../../skills/principle-explain-the-number/SKILL.md) skills. For managed .NET profiling on Windows, also read [`dotnet-perfview-bench-windows`](../../skills/dotnet-perfview-bench-windows/SKILL.md).

Write the claim, workload, environment, and acceptance condition before collecting data. Do not edit production code. Keep diagnostic artifacts and generated benchmark outputs out of tracked paths unless the user requests otherwise. A profiler or tracer run is not a reported performance result.

If the benchmark cannot run because a tool, environment, or baseline is missing, report the gap and do not turn a guess about the code into a measurement.

## Output

- Claim and acceptance condition.
- Setup: versions, configuration, hardware or runner, warmup, and workload.
- Method: trial count, ordering, commands, and what each side ran.
- Measurements: median, range or variance, error counts, and correctness checks.
- Limiter: the resource or code path that bounds the result, with evidence or a named gap.
- Verdict: faster, slower, no measurable difference, inconclusive, or blocked.
- Evidence paths and limitations.

Lead with the verdict. Keep one primary number in PR text and put supporting runs in a linked artifact or notes file.
