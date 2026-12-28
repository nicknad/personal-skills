---
name: bug-investigation
description: Investigate a bug to its first wrong state, reproduce it, and propose a minimal fix with a regression test.
argument-hint: "[symptom, failing test, issue, or logs]"
agent: agent
---

Investigate the reported bug and propose a fix. Do not edit tracked files unless the user explicitly asks for a fix implementation. Put any temporary reproduction files outside tracked paths and clean them up.

Read and follow these canonical skills:

- [`principle-fix-root-causes`](../../skills/principle-fix-root-causes/SKILL.md) to find the first place the system went wrong.
- [`principle-make-the-claim-checkable`](../../skills/principle-make-the-claim-checkable/SKILL.md) to state the expected observation before testing a hypothesis.
- [`principle-verify-it-works`](../../skills/principle-verify-it-works/SKILL.md) to verify against the real artifact.
- [`principle-test-behavior-not-implementation`](../../skills/principle-test-behavior-not-implementation/SKILL.md) when proposing the regression test.
- [`principle-attack-the-premise`](../../skills/principle-attack-the-premise/SKILL.md) when repeated fixes based on the same premise keep failing.

If the symptom is unclear, ask for the reproduction, failing command, logs, or expected versus observed behavior. Search the code, tests, and history for the failing path before proposing a change.

## Output

- Reproduction: exact command, input, and observed result, or why it could not be reproduced.
- Root cause: the first wrong state or decision, with file and line citations, and why the symptom follows.
- Proposed fix: the smallest change at the root cause, affected files, and why it is safe.
- Regression test: the observable behavior to assert and the command to run it.
- Verification: commands run and their results, or the missing precondition that blocked a run.
- Remaining uncertainty: alternative causes not ruled out.

Do not claim a cause or fix was verified if the reproduction or check did not run.
