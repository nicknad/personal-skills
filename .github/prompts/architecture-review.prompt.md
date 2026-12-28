---
name: architecture-review
description: Review a PR range or subsystem for dependency, boundary, and design changes using repository evidence.
argument-hint: "[PR range, branch, subsystem, or path]"
agent: ask
---

Review the architecture of the requested change or subsystem. Stay read-only: do not edit files, create commits, or run commands that change repository state.

Use the repository's canonical skills by reading their files before applying them:

- For a revision range or pull request, follow [`architecture-diff`](../../skills/architecture-diff/SKILL.md). Run its CLI when terminal execution is available and write outputs to a new or empty directory outside tracked files. If terminal execution is unavailable, inspect the diff statically and say that the computed component graph was not produced.
- For a subsystem or placement question, follow [`how`](../../skills/how/SKILL.md) and [`why`](../../skills/why/SKILL.md).
- Apply the relevant principles by reading [`principle-foundational-thinking`](../../skills/principle-foundational-thinking/SKILL.md), [`principle-boundary-discipline`](../../skills/principle-boundary-discipline/SKILL.md), [`principle-laziness-protocol`](../../skills/principle-laziness-protocol/SKILL.md), and [`principle-exhaust-the-design-space`](../../skills/principle-exhaust-the-design-space/SKILL.md).

If no target is supplied, use the current branch against the remote default branch when available, otherwise ask for the range or subsystem.

## Output

- Scope: revisions, paths, and commands or files inspected.
- Evidence-backed change summary: components, edges, or boundaries that changed, with file and line citations.
- Findings: severity, location, impact, and concrete recommendation. Separate observed facts from inferences.
- Open questions and unverified areas: what could not be checked and why.

Do not invent graph nodes, edges, runtime behavior, or architectural intent that the evidence does not support.
