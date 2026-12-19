---
name: principle-explain-the-number
description: "Apply before you measure, and before you trust, report, or act on a measured number: a speedup, a slowdown, a throughput, a latency, or an eval result. Pre-register the decision, effect size or MDE, trial count, and between-trial variance; name the limiter and rule out validity threats."
disable-model-invocation: true
---

# Explain the number

- **Write the decision before you run.** Pre-register the result that would change it, the effect size or minimum detectable effect (MDE), and the trial count. Stop when the confidence interval or between-trial variance spans the effect.
- **Ask "why not double?"** Name the limiter: the resource or code path that bounds the result, from a profile or counters taken during a run. A guess from reading the code is not a limiter.
- **Rule out what else the number could be measuring** (measurement bias, a confounded comparison or untuned side, probe effect, errors, skipped or cached work, code that never ran, or a piece too small to matter). Check construct validity, internal validity, and external validity; rule out each threat with evidence.
- **Keep the trial count, between-trial variance, effect size, confidence interval, and limiter with the number.**

For a performance number, run the [benchmark-checklist](../benchmark-checklist/SKILL.md) skill. For an eval result, ask whether every run did the task, whether the gap holds across trials and models, and whether the scenario matters.
