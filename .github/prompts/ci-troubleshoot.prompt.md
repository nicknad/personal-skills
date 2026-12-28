---
name: ci-troubleshoot
description: Investigate a failing GitHub CI run and report a root cause and proposed fix without changing GitHub state.
argument-hint: "[run URL, PR number, branch, or workflow]"
agent: agent
---

Read and follow the canonical [`fix-ci`](../../skills/fix-ci/SKILL.md) skill. Its procedure, classification order, evidence rules, and report format are authoritative.

Additional constraints for this prompt:

- Do not edit repository files, create branches, commit, push, rerun workflows, or post comments.
- Use read-only GitHub CLI queries such as `gh run list`, `gh run view`, and `gh pr checks` when authentication and network access are available.
- If the run, logs, or repository state cannot be accessed, report exactly what is missing and the one read-only command or user-supplied input that would unblock the investigation.
- Quote the failing log line and name the source of every version number or advisory you cite.

Return the report sections defined by the `fix-ci` skill. If a local check is proposed, state that it has not been run unless you actually ran it on a branch containing the fix.
