# Personal skills

A versioned home for the agent skills I use in OpenCode. The repo is the source of truth. The live install is a path in `~/.config/opencode/config.json`, not a copy.

## Layout

```
skills/
  hitl-mode/                          human-in-the-loop pairing
  automate-me/                        draft a personal -mode skill
  bro/                                plain-language replay of the last reply
  domain-modeling/                    glossary and ADR discipline
  how/                                code walkthroughs and placement
  reframe/                            learn the expert terms for a project
  socratic-tutor/                     teach by questions
  teach/                              explain a change or subsystem
  technical-writing/                  docs, RFCs, READMEs, PR prose
  unslop/                             cut AI tells from prose
  why/                                why the code is shaped this way
  statechart/                         TLA+, Lean 4, Coyote, and Spin evidence
  create-verification-skill/          drive the app like a user
  create-formal-verification-skill/   prove a property tests cannot reach
  maintain-verification-skill/        keep the feature map honest
  maintain-formal-verification-skill/ keep the proof about the current code
  principle-laziness-protocol/        smallest diff, delete before adding
  principle-foundational-thinking/    data shape before logic
  principle-fix-root-causes/          fix the fault, not the symptom
  principle-prove-it-works/           run the real artifact
  principle-sequence-verifiable-units/ one unit, one check
```

## OpenCode

Register the repo once in `~/.config/opencode/config.json`:

```jsonc
{
  "skills": ["C:/Users/<you>/repos/personal-skills/skills"]
}
```

OpenCode reloads config live. Most skills here set `disable-model-invocation: true`, so they stay out of the automatic list. Load one explicitly with `@statechart`, `@hitl-mode`, or `@automate-me`.

The explicit `skills` entry has higher precedence than `~/.config/opencode/skills/`. If a copy still exists in that folder, this repo wins. Remove the old copies when you are ready.

## Principles

`hitl-mode` runs under five principles between checkpoints. They are standalone skills, so another mode can load them too. Read the leaf before applying one.

| Principle | Fires when | Rule |
|---|---|---|
| `principle-laziness-protocol` | Refactoring, sizing a diff, tempted to add a layer | Smallest change. Delete before adding. |
| `principle-foundational-thinking` | Before writing logic | Choose the core types and data structures first. |
| `principle-fix-root-causes` | Debugging | Fix the first place the system went wrong. |
| `principle-prove-it-works` | Before declaring done | Run the real artifact and paste the result. |
| `principle-sequence-verifiable-units` | Multi-step work | One unit, one check, then the next. |

## Statechart

`skills/statechart/` is the production skill. `skills/statechart/prototypes/` is the research trail: the four measured versions, the baseline report, the capability matrix, and the decisions still reserved for the operator. Prototypes are evidence. They are never loaded by an agent.

## Portability

`automate-me` and `how` were adapted from Cursor-specific instructions. The paths now point at `.opencode/skills/`, the question tool replaces `AskQuestion`, and the read-only explorer replaces the Cursor `Task` subagent.

The statechart and verification skills come from pstack. Their output paths now point at `.opencode/skills/`, not `.cursor/skills/`.

## Provenance

The statechart, verification, and principle skills are derived from [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT licensed. The original copyright and permission notice is in [LICENSE](LICENSE).

The remaining skills are local copies for OpenCode.

## Adding a skill

1. Copy the skill directory into `skills/`.
2. Keep `scripts/` and `references/` beside `SKILL.md`.
3. Set `disable-model-invocation: true` unless the skill should auto-fire.
4. Replace Cursor-only paths and tools with their OpenCode equivalents.
5. Commit.
