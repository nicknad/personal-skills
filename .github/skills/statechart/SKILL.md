---
name: statechart
description: "Shared base for the statechart skills: the CLI, evidence tree, exit codes, doctor, replay, and chart rendering. Route TLA+ to statechart-tla, Lean 4 to statechart-lean, .NET concurrency to statechart-coyote, and Promela to statechart-spin. Use for @statechart."
disable-model-invocation: true
---

# statechart

This is a Copilot compatibility entry. The canonical skill is [`skills/statechart/SKILL.md`](../../../skills/statechart/SKILL.md).

Read the canonical file and follow it. Treat `skills/statechart/` as the skill directory for every relative link, reference, script, example, and output path.

TLA+, Lean, and Spin use Docker images; Coyote runs on the Windows host. Confirm toolchain readiness with the skill's `doctor` command and report missing Docker or host tools instead of claiming a check ran.

Do not edit this entry to change the methodology. Update the canonical skill and keep this entry's metadata in sync.
