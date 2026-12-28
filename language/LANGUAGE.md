# Language base

The shared vocabulary and voice for the skills in this repo. Use it to judge whether a skill sounds like the others, and to settle a word choice before adding another synonym.

This base governs the prose in `skills/*/SKILL.md` and the skill descriptions in frontmatter. It does not govern product UI copy, code identifiers, or quoted material.

The visual atlas is in `language/skill-map.html`. It groups the skills by cluster, tone, use case, and problem, and draws the explicit and lexical relations between them. The vocabulary flower is in `language/group-circles.html`. It shows each cluster as an overlapping circle with its keywords, synonyms, and shared terms. The ticket lifecycle is in `language/ticket-lifecycle.html`. It maps the current skills and keywords onto seven states and five branches.

If a skill conflicts with this base, the base wins for a shared term. A skill may add a domain term, but it must define that term on first use.

## How to use it

1. Label the skill. Find its layer and audience in the table below. A skill that spans two layers gets the layer of its primary output.
2. Score it. Run the twelve checks at the end. A score below 20 means the skill needs an alignment pass.
3. Align it. Replace retired terms with canonical ones, then fix voice and formatting. Do not rotate synonyms for variety. Repeat the canonical term.
4. Re-run the audit. `node language/analyze.mjs` writes `language/language-data.json` and prints the current counts.
5. Rebuild the visual map. `node language/build-map.mjs` writes `language/skill-map.html`. Open that file in a browser to explore the groups, tone matrix, and relation graph.

## Labels

Every skill gets one layer, one job, one audience, and one voice.

- **Layer**: the kind of work the skill does.
- **Job**: the outcome in one line.
- **Audience**: who consumes the primary output. `agent` means the output is instructions or an artifact the agent uses. `human` means the output is an explanation the human reads.
- **Voice**: `imperative` commands the agent, `advisory` states a conditional rule, `reference` describes facts, `checklist` asks questions.

| Skill | Layer | Job | Audience | Voice |
|---|---|---|---|---|
| `automate-me` | mode | Draft a personal `-mode` skill from the user's working conventions. | agent | imperative |
| `hitl-mode` | mode | Pair one verifiable move at a time and stop at declared checkpoints. | agent | imperative |
| `benchmark-checklist` | measurement | Vet a performance number before reporting or acting on it. | agent | checklist |
| `dotnet-perfview-bench-windows` | measurement | Diagnose managed .NET CPU, GC, and allocation costs with PerfView and isolate small helpers with BenchmarkDotNet. | agent | imperative |
| `principle-explain-the-number` | measurement | Name the limiter before trusting or reporting a measured number. | agent | advisory |
| `bro` | explanation | Restate the last reply in plain language. | human | imperative |
| `how` | explanation | Explain how a subsystem works and where code belongs. | human | imperative |
| `why` | explanation | Explain why the code is shaped this way, from the record. | human | imperative |
| `teach` | explanation | Teach a body of work through the `how` and `why` skills. | human | imperative |
| `reframe` | thinking | Name the expert terms for what the user is building and rewrite the description. | human | imperative |
| `sharpen` | thinking | Deepen a task and rewrite the prompt to ask for the deeper version. | agent | imperative |
| `principle-attack-the-premise` | thinking | Test the premise shared by failed fixes before writing another fix. | agent | advisory |
| `principle-boundary-discipline` | thinking | Guard data at system boundaries and trust internal types. | agent | advisory |
| `principle-encode-lessons-in-structure` | thinking | Encode a recurring correction as a structural check. | agent | advisory |
| `principle-encode-the-domain` | thinking | Encode the domain in a structure that makes invalid states unrepresentable. | agent | advisory |
| `principle-exhaust-the-design-space` | thinking | Prototype competing designs before committing to a novel one. | agent | advisory |
| `principle-fix-root-causes` | thinking | Fix the first place the system went wrong, not the symptom. | agent | advisory |
| `principle-foundational-thinking` | thinking | Choose core types and data structures before writing logic. | agent | advisory |
| `principle-laziness-protocol` | thinking | Make the smallest change and delete before adding. | agent | advisory |
| `principle-make-the-claim-checkable` | thinking | Make the claim and its evidence explicit before accepting a task. | agent | advisory |
| `principle-make-operations-idempotent` | thinking | Make state-changing operations converge from any stopping point. | agent | advisory |
| `principle-separate-before-serializing-shared-state` | thinking | Give each concurrent actor its own state before adding serialization. | agent | advisory |
| `principle-sequence-verifiable-units` | thinking | Break work into small units that each end in a checkable state. | agent | advisory |
| `principle-subtract-before-you-add` | thinking | Remove dead code and speculative machinery before building. | agent | advisory |
| `unslop` | writing | Cut AI tells from prose. | agent | imperative |
| `technical-writing` | writing | Apply a layered technical-writing standard to docs and PR prose. | agent | reference |
| `ubiquitous-language` | writing | Build and sharpen the project's glossary and ADRs. | agent | imperative |
| `create-verification-skill` | verification | Generate a project-local skill that drives the app like a user. | agent | imperative |
| `maintain-verification-skill` | verification | Keep a verification skill and its feature map honest. | agent | imperative |
| `create-formal-verification-skill` | verification | Generate a project-local skill that formally verifies a property. | agent | imperative |
| `maintain-formal-verification-skill` | verification | Bring a formal verification back in line with changed code. | agent | imperative |
| `principle-verify-it-works` | verification | Check the real thing before declaring the work done. | agent | advisory |
| `principle-test-behavior-not-implementation` | verification | Assert what callers can observe, not how the code is built. | agent | advisory |
| `statechart` | model-checking | Provide the shared CLI, evidence contract, and engine routing. | agent | reference |
| `statechart-tla` | model-checking | Model a system in TLA+ and chart TLC's state graph. | agent | imperative |
| `statechart-lean` | model-checking | Audit a Lean 4 proof and chart its dependencies. | agent | imperative |
| `statechart-coyote` | model-checking | Test .NET concurrency under Coyote's scheduler and replay failures. | agent | imperative |
| `statechart-spin` | model-checking | Check a Promela model with Spin and name counterexample steps. | agent | imperative |
| `fix-ci` | maintenance | Investigate a failing GitHub CI run and propose a fix. | agent | imperative |
| `architecture-diff` | explanation | Draw an evidence-backed architecture diff between two git revisions. | agent | imperative |

Layer sizes: 2 mode, 3 measurement, 5 explanation, 15 thinking, 3 writing, 6 verification, 5 model-checking, 1 maintenance.

## Canonical terms

Use the term in the first column. The last column lists the aliases to retire.

### People and agents

| Term | Meaning | Avoid |
|---|---|---|
| user | The person the work serves. They own the goal and make preference and scope decisions. | human, person, people, operator outside the statechart family. Use reader and learner only as sub-roles. |
| operator | The person who directs a statechart run and decides what to do with a counterexample. Allowed only in the statechart family. | operator outside `statechart`, `statechart-tla`, `statechart-lean`, `statechart-spin`, and `statechart-coyote` |
| agent | The AI actor executing the skill. | assistant, model, bot |
| subagent | A child agent session launched by the main agent. | child, children, worker |
| caller | The code that calls a function or interface. Use only in test and API prose. | client, consumer |

`reader` is allowed in writing and explanation skills for the person reading a document or an output. `learner` is allowed only for the tutorial mode. Both are sub-roles of the user. `human` is allowed only as an adjective in `bro`, as in `plain human language`.

`model` is reserved for a formal model. For the AI model, write `AI model` or name it. Do not write `the model` when you mean the agent.

### Skills

| Term | Meaning | Avoid |
|---|---|---|
| skill | One `SKILL.md` package. | prompt, instruction file |
| mode skill | A skill that sets how a session runs, such as `hitl-mode`. | mode, persona |
| principle | A small conditional rule skill in the `principle-*` family. | leaf, leaf skill |
| base skill | Shared mechanics that other skills load, such as `statechart`. | core skill, parent skill |
| engine skill | One statechart adapter for one verification engine. | backend, driver |
| project-local skill | A skill generated inside a project repo, such as `verify-<app>`. | generated skill, verify skill |
| verification skill | A project-local skill that drives the app or runs a formal check. | verify skill |

### Verification

| Term | Meaning | Avoid |
|---|---|---|
| verify | Establish that a claim holds by observing the real thing. The umbrella word for done-ness. | prove, check, confirm |
| check | One comparison or execution that can pass or fail. | verify, test |
| test | An automated check of code behavior. | check |
| prove, proof | Establish a property formally, over a stated scope. Reserve for formal methods. | verify, evidence |
| validate, validation | Reject malformed data at a system boundary. | verify, check |
| confirm | Repeat a check to remove doubt. Use it rarely. | verify |
| evidence | A captured observation that supports a claim: a screenshot, log, output, diff, trace, or report. | proof, artifact |
| artifact | A file or object produced by a run: a chart, report, trace, or screenshot. | evidence, real artifact |
| result | The outcome of one run or measurement. | output |
| finding | Anything a check surfaces. Classify it as a bug, drift, or gap. | issue |
| bug | A defect in product code. | failure, finding |
| failure | A check that did not pass. The cause may be a bug, drift, or a bad check. | bug |
| drift | A description that no longer matches the code: docs, feature map, model, or verification. | variance, regression |
| gap | Missing coverage or missing capability. | issue |
| variance | Run-to-run spread in a measurement. | drift, noise |
| limiter | The resource or code path that bounds a measurement. | bottleneck |
| budget | A bound on search effort: iterations, depth, or memory. | limit |
| bound | The scope a formal check covers: input size, steps, and assumptions. | budget |
| verdict | The pass, fail, or inconclusive outcome of a check. | result |
| real | The production thing, not a stand-in. | actual, live |

`real artifact` is retired. It mixes two senses. Write `the real thing` when you mean the running product, and `artifact` when you mean a produced file.

### Work and runs

| Term | Meaning | Avoid |
|---|---|---|
| task | The work to be done. | job |
| prompt | The text given to an agent. | request, task |
| request | The user's ask in conversation. | prompt, query |
| description | A written account of what is being built, used by `reframe`. | spec |
| run | One execution of a command or tool. | pass |
| routine | A named sequence of steps in a skill. | pass |
| pass | A check succeeds. Use it as a verb or a result, not as a noun for a routine. | run, traversal |
| iteration | One repetition inside a bounded search. | loop, run |
| trial | One repetition in a benchmark or experiment. | run, iteration |
| session | One agent conversation or one app instance. | run |
| attempt | One try that may fail. | iteration |
| checkpoint | A declared point where the agent stops for a user decision. | gate |
| unit | The smallest change that can be checked. | step |
| move | One reversible action in a pairing session. | step |

### Code containers

| Term | Meaning | Avoid |
|---|---|---|
| repo | The git repository. | repository, checkout |
| codebase | The source tree as a body of code. | repo |
| project | The product or system being built, which may span repos. | repo, codebase |
| checkout | A local working copy. Use only when the distinction matters. | repo |
| workspace | The editor or session root. Use only for the OpenCode workspace. | repo |

### Statechart

| Term | Meaning | Avoid |
|---|---|---|
| property | A statement that must hold. | rule |
| invariant | A property that holds in every reachable state. | property |
| rule | The user-facing plain-language statement of a property. Use it only in the chart and hand-off layer. | property |
| counterexample | A failing behavior. Use it generically across engines. | trace, trail |
| trace | Coyote's JSON record of one schedule. Use only for Coyote. | counterexample |
| trail | Spin's file that records one counterexample. Use only for Spin. | trace |
| schedule | The interleaving Coyote controls. | trace |
| chart | The rendered Mermaid output. | graph, diagram |
| state graph | The mathematical object TLC explores. | chart |

Every rule maps to a property or invariant. Say which one in the hand-off.

## Voice

Default to the imperative, present tense. The agent is the actor, so name the action and leave the subject implicit.

- Write `Check the output`, not `The output should be checked`.
- Address the user as `the user` in instructions. Address them as `you` only inside text the skill produces for them.
- Do not write `we` for the agent and the user together. Name who acts.
- Use `must` for a hard requirement, `never` for a prohibition, `should` for a default with a stated exception, and `may` for permission. Do not use `should` for a requirement.
- Use `do not` in rules and `don't` in explanatory prose. Do not mix both in one sentence.
- Keep one idea per sentence. Split a sentence the reader has to reread.
- Prefer the concrete noun to the metaphor. A test harness is concrete; scaffolding for temporary code is a metaphor, so write `temporary code`.
- Do not write `simply`, `easy`, or `quickly` in a procedure.
- Do not use an em dash. Use a period, a comma, or a colon before a list.
- Use sentence case headings. `Write the spec`, not `Write the Spec`.
- Use one name per thing. Repeat it. Do not rotate synonyms for variety.

### The two exceptions

`unslop` and `technical-writing` must name the patterns they ban, such as `additionally` or `em dash`. A mention is not a use. When a rule lists a banned word, quote it in backticks or mark it as a mention.

A term on the unslop metaphor list is allowed when it names a concrete artifact in the domain. `Test harness` and `app surface` are concrete. `Scaffolding` for temporary code is not.

## Description grammar

Frontmatter descriptions are the most-read part of a skill. Use the pattern for the skill's family. Keep the what and the when in separate sentences.

| Family | Shape | Example |
|---|---|---|
| Capability | `<Imperative verb phrase>. Use for <trigger>.` | `Drive the app like a user and capture evidence. Use for @verify-app.` |
| Principle | `Apply when <precondition>. <Rule in one sentence>.` | `Apply when debugging. Fix the first place the system went wrong.` |
| Mode | `<What the session does>. Load with @<name> or for <trigger>.` | `Pair one move at a time. Load with @hitl-mode.` |
| Engine | `<What it checks>. Load after the statechart base skill. Use for <trigger>.` | `Check a Promela model with Spin. Load after the statechart base skill.` |

Do not start a description with `This skill`. Do not list five triggers when one covers the case. Keep it a YAML scalar and quote it when it contains a colon or a quote.

## References

- Write `@name` when telling the user how to load a skill. Example: `Load @statechart`.
- Write `` `name` `` when referring to a skill inside instructions. Example: `The statechart base skill owns the CLI.`
- Do not write `/name`. That is the old Cursor command form and does not match how these skills load in OpenCode.
- Write repo-relative paths as `skills/<name>/SKILL.md`. Use `<skill dir>` only inside a skill that can be installed anywhere.
- Name product versions and spellings exactly: TLA+, Lean 4, Coyote, Spin, Promela, Mermaid, Pele, .NET.

## Evaluation

Score each skill from 0 to 2 on each check. The target is 22 out of 24.

| Check | 0 | 1 | 2 |
|---|---|---|---|
| Reader noun | Two or more names for the user. | One slip. | `user` throughout, with a defined sub-role if needed. |
| Verification verbs | `prove` used for everyday checking. | One ambiguous use. | verify, check, test, prove, validate each used per the table. |
| Finding nouns | `issue` or `failure` used for a bug. | One ambiguous use. | finding, bug, failure, drift, gap each used per the table. |
| Run nouns | `pass` used as a routine noun. | One slip. | run, routine, iteration, trial, session each used per the table. |
| Skill taxonomy | `leaf` or `verify skill`. | One slip. | skill, mode, principle, base, engine, project-local, verification. |
| Evidence nouns | `real artifact` or `proof` for evidence. | One slip. | evidence, artifact, proof, result each used per the table. |
| Voice | Passive or `we` hides the actor. | One slip. | Imperative, actor named, `we` absent. |
| Headings | Title Case. | One slip. | Sentence case throughout. |
| Punctuation | Em dash or banned filler. | One slip. | No em dashes, no banned filler, periods over semicolons. |
| References | `/name` form. | One slip. | `@name` for loading, backticks for internal references. |
| Description | No trigger or more than two sentences. | One slip. | Matches the family pattern. |
| One name per thing | Synonyms rotate. | One slip. | One canonical term, repeated. |

A hard rule is a 0 on any of checks 1, 2, 5, 7, 9, or 10. Fix a hard rule before shipping a skill. The rest are soft rules. Allow at most two soft slips per skill.

## Files

- `labels.json`: layer, job, audience, and voice for every skill.
- `enrichment.json`: tone, use case, cluster, challenge, and problem for every skill.
- `relations.json`: explicit calls, governs, loads, and handoff edges.
- `group-keywords.json`: group keywords, synonyms, and pairwise overlaps.
- `ticket-lifecycle.json`: lifecycle states, skills, keywords, and transitions.
- `analyze.mjs`: measures the corpus and checks the hard rules.
- `build-map.mjs`: joins the label files and writes the atlas.
- `build-circles.mjs`: writes the overlapping-circle vocabulary page.
- `build-lifecycle.mjs`: writes the ticket lifecycle page.
- `build-lifecycle.test.mjs`: node:test guards for the lifecycle build.
- `language-data.json`: generated counts, variants, and per-skill terms.
- `skill-map.html`: the visual atlas.
- `group-circles.html`: the group vocabulary flower.
- `ticket-lifecycle.html`: the ticket lifecycle map.
- `proposals/TELEMETRY.md`: the draft telemetry skills proposal.

## Decisions

These choices are open until the repo owner confirms them. Until then, the default in this document stands.

- `principle-verify-it-works` is the renamed `principle-prove-it-works`. The base reserves `prove` for formal proof, so the old name is retired.
- `operator` is a defined sub-role in the statechart family: the person who directs a verification run and decides what to do with a counterexample. Use `user` everywhere else. The checker allows `operator` only in skills whose names start with `statechart`.
- `reader` and `learner` stay as document roles in `technical-writing`.
- `hitl-mode` keeps its directory name. Its frontmatter `name` should become `hitl-mode`.
