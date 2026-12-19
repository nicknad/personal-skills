---
name: principle-subtract-before-you-add
description: "Apply when sequencing additive work, refactor, or rewrite. Remove dead code, speculative validators, and stub references first, then build on the simpler base; shrink API surface area and keep only boundary validation the task description demands."
disable-model-invocation: true
---

# Subtract before you add

When evolving a system, remove complexity first, then build. Default to subtraction and YAGNI for speculative edge cases.

Make simplification a continual investment. Leave the design slightly simpler and more capable behind the same or smaller public API surface area than you found it. Prefer duplication over the wrong abstraction; treat leftover complexity as technical debt.

- Use two hats: separate preparatory refactoring from behavior change. For legacy code, add characterization tests before refactoring.
- Sequence removal before construction and cut before you polish.
- Design for observed usage, not speculative edge cases. No speculative validators, parsers, or validation checks beyond what the task description demands; validation belongs at boundaries.
- Simplify prompts and remove redundant instructions or excessive templates.
- When a reference has no novel content, delete it rather than leaving a stub. Distinguish a stub page from a test stub.
- For large rewrites, use a strangler fig rather than a big-bang replacement.
