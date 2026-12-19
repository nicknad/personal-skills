---
name: sharpen
description: "Rewrite a prompt to raise rigor within its fixed scope using primary sources, a protocol, a test oracle, bounded spikes, and explicit value judgments. Use for \"sharpen this task\" or @sharpen."
disable-model-invocation: true
---

# Sharpen

Make the task more rigorous within its fixed scope. Preserve the user's goal, deliverables, and constraints. Raise rigor, not scope. Do not answer the task.

Before rewriting, work through four compact points:

1. **Expert practice and failure modes.** Name the decision points, checks, and failure modes an expert would use here, especially what the prompt is not asking for. Do not appeal to an unnamed "top professional".

2. **Primary sources and limits.** Name the first-hand material the agent must inspect first: source code, config, tests, fixtures, logs, source data, specs, or original papers. Say to cite it. State access, privacy, consent, and licensing limits. If some or all primary sources are unavailable, say so plainly. Do not invent facts, citations, or measurements. Require the rewritten prompt itself to carry this fallback: produce an explicitly labeled reference draft from stated assumptions where useful instead of refusing the whole task, and mark affected claims unverified or blocked.

3. **Protocol, oracle, and verification.** State the method as an ordered protocol: inputs, tools, steps, decision rules, and analysis. Pre-register the acceptance criteria, the test oracle (the source of expected results, independent of the implementation), and the observation that would falsify the claim. Name who or what verifies independently of the producer, what evidence is captured, and how the verdict is recorded. If no independent verifier is available, mark verification pending rather than claiming it passed.

4. **Empirical choices and value judgments.** For each choice an experiment can settle, state a falsifiable question and a time-boxed spike with a stop rule and a recommendation from observation. Cap spikes at one or two and skip one when existing evidence is cheaper. For product or preference choices no experiment can settle, give the user options, consequences, and your recommendation; do not decide them yourself.

Then rewrite the prompt to ask for exactly that:

- State the in-scope and out-of-scope boundary; add no unrequested deliverables.
- Carry the missing-source fallback in the rewritten prompt itself: if required sources, data, or checks are missing, ask for what would unblock them, state what is assumed, deliver an explicitly labeled reference draft where useful, and report only what was actually checked. Mark affected items unverified or blocked instead of inventing facts or refusing the whole task.
- Keep the method proportional to the task; do not force ceremony where a simpler check settles it.
- Include code, tables, or long enumerations only when they are part of the requested deliverable; otherwise summarize evidence and findings compactly.
- Use concrete nouns and explicit pass/fail criteria instead of vague spatial words such as "deeper", "bigger", "rawer", or "right".
- Define the output contract: what to deliver, how to present evidence and verdicts, and how to handle blocked or unverified items.
- Use the project's canonical terms where they fit: `prompt`, `task`, `user`, `agent`, `verify`, `evidence`, `result`, `artifact`, `test oracle`, `acceptance criteria`, `primary source`, `protocol`, `spike`, `value judgment`, and `independent verification`.

Keep it tight. Aim for the clarity of the original sharpen with the rigor of the improved version, not a template longer than the task requires.

Output format: a short `## Sharpen analysis` with the four points, then `## Rewritten prompt`. No other commentary.
