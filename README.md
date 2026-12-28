# Personal skills

A versioned home for the agent skills I use in OpenCode. The repo is the source of truth. The live install is a path in `~/.config/opencode/opencode.json` or `opencode.jsonc`, not a copy.

## Layout

```
skills/
  hitl-mode/                          human-in-the-loop pairing
  automate-me/                        draft a personal -mode skill
  bro/                                plain-language replay of the last reply
  ubiquitous-language/                glossary, ADR, and shared terms
  sharpen/                            deepen a task before rewriting it
  how/                                code walkthroughs and placement
  reframe/                            learn the expert terms for a project
  teach/                              explain a change or subsystem
  technical-writing/                  docs, RFCs, READMEs, PR prose
  unslop/                             cut AI tells from prose
  why/                                why the code is shaped this way
  statechart/                         shared statechart CLI and evidence contract
  statechart-tla/                     TLA+ models and TLC charts
  statechart-lean/                    Lean 4 proof audit charts
  statechart-coyote/                  .NET concurrency with Coyote
  statechart-spin/                    Promela model checking with Spin
  create-verification-skill/          drive the app like a user
  create-formal-verification-skill/   prove a property tests cannot reach
  maintain-verification-skill/        keep the feature map honest
  maintain-formal-verification-skill/ keep the proof about the current code
  principle-laziness-protocol/        smallest diff, delete before adding
  principle-make-the-claim-checkable/ make the claim and evidence explicit
  principle-foundational-thinking/    data shape before logic
  principle-fix-root-causes/          fix the fault, not the symptom
  principle-verify-it-works/           run the real artifact
  principle-sequence-verifiable-units/ one unit, one check
  principle-subtract-before-you-add/  remove before building
  principle-boundary-discipline/      guard the boundary, trust inside
  principle-test-behavior-not-implementation/ assert what callers observe
  principle-attack-the-premise/       test the shared premise first
  principle-explain-the-number/       name the limiter
  principle-make-operations-idempotent/ converge from any stopping point
  principle-separate-before-serializing-shared-state/ own state per actor
  principle-encode-lessons-in-structure/ encode a recurring rule as a check
  principle-exhaust-the-design-space/ prototype the novel choice
  principle-encode-the-domain/        encode the domain in a structure
  benchmark-checklist/                vet a performance number
  dotnet-perfview-bench-windows/      PerfView captures and BenchmarkDotNet microbenchmarks
  fix-ci/                             investigate a failing GitHub CI run and propose a fix
  architecture-diff/                  evidence-backed architecture diff of a PR
```

## Language

`language/LANGUAGE.md` is the shared vocabulary and voice for the skills. `language/AUDIT.md` records the current drift, and `language/labels.json` labels every skill by layer, job, audience, and voice. `language/skill-map.html` is the visual atlas: groups, tone and use-case matrix, relation graph, and conclusions. `language/group-circles.html` is the vocabulary flower: overlapping group circles with keywords, synonyms, and every pairwise overlap. `language/ticket-lifecycle.html` maps the current 40 skills and their keywords onto a ticket lifecycle. The proposed telemetry skills are drafted in `language/proposals/TELEMETRY.md`. Run `node language/analyze.mjs --check` to test the hard rules and print the current counts, then rebuild the pages with `node language/build-map.mjs`, `node language/build-circles.mjs`, and `node language/build-lifecycle.mjs`. Run `node --test language/build-lifecycle.test.mjs` for the lifecycle build's data guards.

## OpenCode

Register the repo once in `~/.config/opencode/opencode.json` (or `opencode.jsonc`). OpenCode V2 does not read `config.json`:

```jsonc
{
  "skills": ["C:/path/to/personal-skills/skills"]
}
```

OpenCode reloads config live. Most skills here set `disable-model-invocation: true`, so they stay out of the automatic list and may not appear in a skill picker. Load one explicitly by typing its exact ID, such as `@statechart`, `@hitl-mode`, or `@automate-me`.

The explicit `skills` entry has higher precedence than `~/.config/opencode/skills/`. If a copy still exists in that folder, this repo wins for the same ID. The old copies still register IDs this repo no longer has, such as `domain-modeling`, so remove them when you are ready.

## Commands and agents

`opencode/commands/review-panel.md` and `opencode/agents/reviewer.md` plus `opencode/agents/disprover.md` are the source of truth for the `/review-panel` command and its subagents. Copy them into `~/.config/opencode/commands/` and `~/.config/opencode/agents/` to install. Unlike skills, commands and agents are discovered by file location, not by a path in `opencode.json`.

## Principles

`hitl-mode` runs under five default principles between checkpoints. Eleven more fire only when their precondition is true. All are standalone skills, so another mode can load them too. Read the principle before applying one.

| Principle | Fires when | Rule |
|---|---|---|
| `principle-laziness-protocol` | Refactoring, sizing a diff, tempted to add a layer | Smallest change. Delete before adding. |
| `principle-foundational-thinking` | Before writing logic | Choose the core types and data structures first. |
| `principle-fix-root-causes` | Debugging | Fix the first place the system went wrong. |
| `principle-verify-it-works` | Before declaring done | Run the real artifact and paste the result. |
| `principle-sequence-verifiable-units` | Multi-step work | One unit, one check, then the next. |
| `principle-subtract-before-you-add` | Sequencing an addition, refactor, or rewrite | Remove dead code and stubs before building. |
| `principle-boundary-discipline` | Wiring validation, errors, or adapters | Guard the boundary, trust internal types. |
| `principle-test-behavior-not-implementation` | Writing, changing, or keeping a test | Assert what the caller can observe. |
| `principle-attack-the-premise` | Two fixes sharing a premise failed the same gate | Test the premise before another fix. |
| `principle-explain-the-number` | Before trusting or reporting a measured number | Name the limiter. |
| `principle-make-the-claim-checkable` | Triaging a task or accepting a change | Name the check or measurement before starting. |
| `principle-make-operations-idempotent` | Commands or loops amid crashes and retries | Converge to the same state. |
| `principle-separate-before-serializing-shared-state` | Concurrent actors writing the same state | Give each its own; serialize only a real invariant. |
| `principle-encode-lessons-in-structure` | The same instruction a second time, or a recurring correction | Encode it as a check, not more prose. |
| `principle-exhaust-the-design-space` | A novel interaction or architecture with no precedent | Build two or three prototypes first. |
| `principle-encode-the-domain` | Writing stateful or branchy code, or a repeated shape assumption | Encode the domain in a structure; make invalid states unrepresentable. |

`principle-redesign-from-first-principles` is integrated directly into `hitl-mode` under **Changing an existing design**, not shipped as a separate principle.

`benchmark-checklist` is a dependency of `principle-explain-the-number`.

## Statechart

`skills/statechart/` is the shared base: the CLI, evidence tree, exit codes, replay, and renderer. `skills/statechart-tla/`, `statechart-lean/`, `statechart-coyote/`, and `statechart-spin/` are the engine skills; each refers back to the base and holds only its own workflow. TLA+, Spin, and Lean run primarily in Docker images built from `skills/statechart/docker/`; Coyote runs primarily on the Windows host. `skills/statechart/references/decisions.md` records that split and why the other prototype directions (no-TLC preview, Coyote advisor/generator, TLA+→Promela) were rejected. The full prototype evidence remains in git history at `9b6395f`.

The engine split is a documentation split, not a code fork. All engine code stays in `skills/statechart/scripts/`. Copying a single engine skill without the base will break it.

## Portability

`automate-me` and `how` were adapted from Cursor-specific instructions. The paths now point at `.opencode/skills/`, the question tool replaces `AskQuestion`, and the read-only explorer replaces the Cursor `Task` subagent.

The statechart and verification skills come from pstack. Their output paths now point at `.opencode/skills/`, not `.cursor/skills/`.

## Provenance

The statechart, verification, principle, benchmark, and sharpen skills are derived from [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT licensed.

`ubiquitous-language` and its glossary and ADR formats are adapted from Matt Pocock's [`domain-modeling`](https://github.com/mattpocock/skills/tree/main/skills/engineering/domain-modeling) skill, MIT licensed. The skill was renamed for OpenCode and its wording tightened; the structure and rules follow the original.

The remaining skills are local work for OpenCode.

Both upstream copyright and permission notices are preserved in [LICENSE](LICENSE).

## License

MIT. See [LICENSE](LICENSE).

## Adding a skill

1. Copy the skill directory into `skills/`.
2. Keep `scripts/` and `references/` beside `SKILL.md`.
3. Set `disable-model-invocation: true` unless the skill should auto-fire.
4. Replace Cursor-only paths and tools with their OpenCode equivalents.
5. Commit.
