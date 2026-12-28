---
name: statechart-formalize
description: Model or audit a system with the repository statechart skills, run the appropriate checker, and report evidence in plain language.
argument-hint: "[problem, model path, or theorem] [engine: tla|spin|coyote|lean]"
agent: agent
---

Formalize or check the requested behavior with the repository's canonical statechart skills. Read the files before acting:

- Always start with the base [`statechart`](../../skills/statechart/SKILL.md) skill for the CLI, evidence tree, exit codes, replay, and rendering rules.
- Select the engine skill that fits the input: [`statechart-tla`](../../skills/statechart-tla/SKILL.md) for TLA+, [`statechart-spin`](../../skills/statechart-spin/SKILL.md) for Promela, [`statechart-coyote`](../../skills/statechart-coyote/SKILL.md) for .NET concurrency, or [`statechart-lean`](../../skills/statechart-lean/SKILL.md) for Lean 4 proofs. If the user asks for a reusable project-local check, also read [`create-formal-verification-skill`](../../skills/create-formal-verification-skill/SKILL.md).
- Apply [`principle-verify-it-works`](../../skills/principle-verify-it-works/SKILL.md) before reporting a verdict.

Work in a new or empty `--out` directory. Keep generated models, charts, and evidence out of tracked paths unless the user asks to add them. Run the skill's `doctor` or environment check first when a toolchain is required. If Docker, Lean, .NET, Coyote, or another required tool is unavailable, stop and report the missing prerequisite instead of simulating a result.

Do not weaken a property, hide a counterexample, or claim a proof beyond its stated bounds. Do not edit product code unless the user asks.

## Output

- Target and property: what system behavior is checked and the plain-language rule.
- Tool and environment: engine, model or proof files, command, and toolchain status.
- Bounds and assumptions: iterations, depth, memory, model scope, and exclusions.
- Verdict: pass, counterexample, inconclusive, or blocked, using the skill's exit-code meaning.
- Evidence: paths to reports, charts, traces, or trails, plus the command to regenerate them.
- Counterexamples: numbered steps in the operator's words, or none.
- Changes: verification files created or updated, if any.
- Not covered and unresolved findings.
