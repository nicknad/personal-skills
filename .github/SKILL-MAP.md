# Skill to Copilot integration map

Every canonical skill in `skills/<name>/SKILL.md` has a matching thin discovery entry in `.github/skills/<name>/SKILL.md`. The entries contain metadata and a pointer to the canonical skill; the canonical file remains the single implementation. Prompts and agents delegate to these skills instead of repeating their procedures.

| Skill | Layer | Copilot integration | Adaptation or notes |
|---|---|---|---|
| [automate-me](../skills/automate-me/SKILL.md) | mode | Skill | Wrapper maps OpenCode skill paths, question handling, and session-history limits. |
| [hitl-mode](../skills/hitl-mode/SKILL.md) | mode | Skill | Manual invocation in Copilot IDEs; references `ubiquitous-language` formats. |
| [benchmark-checklist](../skills/benchmark-checklist/SKILL.md) | measurement | Skill; prompt `benchmark-evaluation`; agent `Performance Analyst` | No OpenCode-specific dependency. |
| [bro](../skills/bro/SKILL.md) | explanation | Skill | No dedicated prompt or agent. |
| [how](../skills/how/SKILL.md) | explanation | Skill; prompt `architecture-review`; agent `Architect` | Wrapper replaces the OpenCode-only `explore` subagent with available read-only tools. |
| [why](../skills/why/SKILL.md) | explanation | Skill; prompt `architecture-review`; agent `Architect` | No OpenCode-specific dependency. |
| [teach](../skills/teach/SKILL.md) | explanation | Skill | Wrapper notes that image generation is not a portable Copilot tool; use Mermaid or text when unavailable. |
| [reframe](../skills/reframe/SKILL.md) | thinking | Skill | No dedicated prompt or agent. |
| [sharpen](../skills/sharpen/SKILL.md) | thinking | Skill | No dedicated prompt or agent. |
| [unslop](../skills/unslop/SKILL.md) | writing | Skill; prompt `technical-writing` | Used by the writing workflow. |
| [technical-writing](../skills/technical-writing/SKILL.md) | writing | Skill; prompt `technical-writing` | No OpenCode-specific dependency. |
| [ubiquitous-language](../skills/ubiquitous-language/SKILL.md) | writing | Skill; prompt `technical-writing` | Auto-discoverable; no OpenCode-specific dependency. |
| [create-verification-skill](../skills/create-verification-skill/SKILL.md) | verification | Skill; agent `Test Engineer` | Wrapper directs Copilot projects to write generated skills under `.github/skills/`. |
| [maintain-verification-skill](../skills/maintain-verification-skill/SKILL.md) | verification | Skill; agent `Test Engineer` | Wrapper adds `.github/skills/verify-*/` to the search locations. |
| [create-formal-verification-skill](../skills/create-formal-verification-skill/SKILL.md) | verification | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Wrapper directs Copilot projects to `.github/skills/` for generated skills. |
| [maintain-formal-verification-skill](../skills/maintain-formal-verification-skill/SKILL.md) | verification | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Wrapper adds `.github/skills/` to the search locations. |
| [fix-ci](../skills/fix-ci/SKILL.md) | maintenance | Skill; prompt `ci-troubleshoot` | Uses `gh` and repository toolchains; prompt keeps the workflow report-only. |
| [architecture-diff](../skills/architecture-diff/SKILL.md) | explanation | Skill; prompt `architecture-review`; agent `Architect` (read-only) | Optional `render-visual` skill is external; use native Mermaid otherwise. |
| [statechart](../skills/statechart/SKILL.md) | model-checking | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Shared base skill for the four engine skills. |
| [statechart-tla](../skills/statechart-tla/SKILL.md) | model-checking | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Requires Node and Docker, or the documented host fallback. |
| [statechart-lean](../skills/statechart-lean/SKILL.md) | model-checking | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Requires Node and Docker, or the documented host fallback. |
| [statechart-coyote](../skills/statechart-coyote/SKILL.md) | model-checking | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Requires the Windows host .NET SDK and Coyote CLI. |
| [statechart-spin](../skills/statechart-spin/SKILL.md) | model-checking | Skill; prompt `statechart-formalize`; agent `Formal Methods Specialist` | Requires Node and Docker, or the documented host fallback. |
| [dotnet-perfview-bench-windows](../skills/dotnet-perfview-bench-windows/SKILL.md) | measurement | Skill; prompt `benchmark-evaluation`; agent `Performance Analyst` | Requires Windows, PerfView, and .NET tooling where applicable. |
| [principle-attack-the-premise](../skills/principle-attack-the-premise/SKILL.md) | thinking | Skill; prompts `bug-investigation`, `architecture-review`; agent `Architect` | Principle applied on its precondition. |
| [principle-boundary-discipline](../skills/principle-boundary-discipline/SKILL.md) | thinking | Skill; prompts `architecture-review`; agent `Architect`, `Security Reviewer` | Principle applied at validation and adapter boundaries. |
| [principle-encode-lessons-in-structure](../skills/principle-encode-lessons-in-structure/SKILL.md) | thinking | Skill | Applies to repository maintenance and review. |
| [principle-encode-the-domain](../skills/principle-encode-the-domain/SKILL.md) | thinking | Skill | Applies when writing stateful or branchy code. |
| [principle-exhaust-the-design-space](../skills/principle-exhaust-the-design-space/SKILL.md) | thinking | Skill; prompt `architecture-review`; agent `Architect` | Principle applied to novel design decisions. |
| [principle-explain-the-number](../skills/principle-explain-the-number/SKILL.md) | measurement | Skill; prompt `benchmark-evaluation`; agent `Performance Analyst` | Principle applied before reporting measurements. |
| [principle-fix-root-causes](../skills/principle-fix-root-causes/SKILL.md) | thinking | Skill; prompt `bug-investigation`; prompt `ci-troubleshoot` | Referenced by `fix-ci`. |
| [principle-foundational-thinking](../skills/principle-foundational-thinking/SKILL.md) | thinking | Skill; prompt `architecture-review`; agent `Architect` | Principle applied before logic design. |
| [principle-laziness-protocol](../skills/principle-laziness-protocol/SKILL.md) | thinking | Skill; prompt `architecture-review`; agent `Architect` | Principle applied to diff size and abstraction decisions. |
| [principle-make-operations-idempotent](../skills/principle-make-operations-idempotent/SKILL.md) | thinking | Skill | Applies to retries, restarts, and convergent operations. |
| [principle-make-the-claim-checkable](../skills/principle-make-the-claim-checkable/SKILL.md) | thinking | Skill; prompts `bug-investigation`, `benchmark-evaluation`; agent `Security Reviewer` | Principle applied when scoping work or accepting a claim. |
| [principle-separate-before-serializing-shared-state](../skills/principle-separate-before-serializing-shared-state/SKILL.md) | thinking | Skill; agent `Formal Methods Specialist` | Principle applied to concurrent shared state. |
| [principle-sequence-verifiable-units](../skills/principle-sequence-verifiable-units/SKILL.md) | thinking | Skill; agent `Test Engineer` | Principle applied to multi-step work. |
| [principle-subtract-before-you-add](../skills/principle-subtract-before-you-add/SKILL.md) | thinking | Skill; prompt `architecture-review`; agent `Architect` | Principle applied to additive changes and rewrites. |
| [principle-test-behavior-not-implementation](../skills/principle-test-behavior-not-implementation/SKILL.md) | verification | Skill; prompt `bug-investigation`; agent `Test Engineer` | Principle applied to test design and review. |
| [principle-verify-it-works](../skills/principle-verify-it-works/SKILL.md) | verification | Skill; prompts `bug-investigation`, `statechart-formalize`; agents `Test Engineer`, `Performance Analyst`, `Formal Methods Specialist` | Principle applied before declaring work done. |

## Prompt and agent coverage

- Prompts: `architecture-review`, `bug-investigation`, `ci-troubleshoot`, `statechart-formalize`, `technical-writing`, `benchmark-evaluation`.
- Agents: `Architect`, `Security Reviewer`, `Test Engineer`, `Performance Analyst`, `Formal Methods Specialist`.
- Skills without a dedicated prompt or agent remain available through Copilot skill discovery and the canonical `skills/` directory. They were not copied into extra wrappers just to match the file count.
