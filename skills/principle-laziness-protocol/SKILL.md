---
name: principle-laziness-protocol
description: "Apply when refactoring, evaluating diff size, or tempted to add abstractions, layers, or flag arguments. Apply YAGNI and Simple Design: delete dead code and keep the smallest behavior-preserving change by fewest elements, not fewest lines."
disable-model-invocation: true
---

# Simple Design

- **Apply YAGNI and Beck's four rules of Simple Design.** Bias toward deletion, dead-code removal, and the smallest behavior-preserving change (passes the tests, reveals intention, removes duplication, fewest elements). Do not use line count as a proxy for conceptual change size: a compressed hack can be fewer lines and worse.
- **Consolidate decisions under DRY, specifically the single choice principle,** once Rule of Three or AHA (Avoid Hasty Abstractions) shows real repetition. Do not duplicate the same choice across places.
- **Replace flag arguments** with separate methods (Replace Parameter with Explicit Methods). Do not pass a result as a simple boolean flag.
- **Use two hats.** Separate preparatory refactoring from behavior change, keep commits small (small CLs), and do not mix them.
