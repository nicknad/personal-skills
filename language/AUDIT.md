# Language audit

**Corpus:** 37 skills, 15,566 words, 14,315 of them in prose.
**Hard-rule check:** 14 violations.
**Verdict:** the tone is already coherent. The drift is in nouns, not voice. Three term families carry most of it: the person, the run, and the verification. The statechart and maintenance skills are the largest single sources.

## What I measured

- Every `skills/*/SKILL.md`, not the nested `references/`, `example/`, or `prototypes/` copies.
- Frontmatter descriptions and body prose. Code fences, inline code, and URLs are stripped.
- Content-word frequency, document frequency, bigrams, trigrams, and a TF-IDF-style distinctiveness score per skill.
- Variant groups for the terms that carry meaning in this repo: people, verification, findings, evidence, work items, code containers, skill kinds, runs, reporting, change, measurement, and formal nouns.
- Style signals: em dashes, semicolons, headings, second person, modality, banned words, sentence length, and the first sentence.
- Labels for all 37 skills in `language/labels.json`.

The raw data is in `language/language-data.json`. The canonical terms and the scoring rubric are in `language/LANGUAGE.md`. The visual atlas is `language/skill-map.html`.

The 14 hard-rule violations break down as:

| Rule | Violations |
|---|---:|
| Person noun | 6 |
| `verify skill` | 3 |
| `pass` noun | 2 |
| `real artifact` | 2 |
| `leaf skill` | 1 |

## Corpus in numbers

| Layer | Skills | Words | Members |
|---|---:|---:|---|
| mode | 2 | 1,661 | `automate-me`, `hitl-mode` |
| measurement | 2 | 1,005 | `benchmark-checklist`, `principle-explain-the-number` |
| explanation | 5 | 2,004 | `bro`, `how`, `socratic-tutor`, `teach`, `why` |
| thinking | 14 | 1,826 | 12 principles, `reframe`, `sharpen` |
| writing | 3 | 1,474 | `technical-writing`, `ubiquitous-language`, `unslop` |
| verification | 6 | 4,227 | four create/maintain skills, two principles |
| model-checking | 5 | 3,369 | `statechart` and four engines |

The 20 most frequent content words:

| Word | Count | Skills | Word | Count | Skills |
|---|---:|---:|---|---:|---:|
| `one` | 140 | 27 | `first` | 41 | 20 |
| `code` | 111 | 24 | `name` | 41 | 16 |
| `skill` | 108 | 16 | `never` | 41 | 17 |
| `run` | 84 | 18 | `write` | 39 | 20 |
| `every` | 71 | 24 | `step` | 38 | 10 |
| `state` | 71 | 20 | `keep` | 36 | 15 |
| `user` | 70 | 13 | `say` | 35 | 12 |
| `check` | 60 | 16 | `evidence` | 34 | 14 |
| `use` | 59 | 21 | `read` | 34 | 20 |
| `change` | 48 | 16 | `chart` | 32 | 4 |

The most frequent bigrams are `the user` (57 in 10 skills), `the code` (48 in 11), and `the operator` (21 in 6). `one`, `every`, and `never` are the house voice: one unit, every case, never claim. That is a signature, not drift.

## Findings

### P0. The human has five names

This is the clearest drift in the corpus.

| Name | Uses | Skills | Where |
|---|---:|---:|---|
| `user` | 74 | 12 | Most skills |
| `operator` | 18 | 5 | `statechart` 3, `statechart-tla` 10, `statechart-lean` 2, `statechart-spin` 2, `statechart-coyote` 1 |
| `human` | 7 | 6 | `hitl-mode` 2, `automate-me`, `bro`, `create-verification-skill`, `principle-verify-it-works`, `teach` |
| `person` | 3 | 1 | `teach` |
| `reader` | 8 | 6 | Mostly `technical-writing` |
| `learner` | 1 | 1 | `technical-writing` |

Counts in this table are body prose only. The keyword table above includes frontmatter descriptions.

All 18 `operator` uses are in the statechart family, where `operator` is now a defined sub-role: the person who directs a verification run. `reframe` now uses `user`. `hitl-mode` still uses both `user` and `human` within the same file. `teach` uses `person` for the same role that every other explanation skill calls `user`.

Fix: keep `operator` only in the statechart family and define it in the base. Replace `human` and `person` with `user`. The `bro` use of `human` is an adjective, not a role, and stays.

Files: `hitl-mode`, `automate-me`, `create-verification-skill`, `principle-verify-it-works`, `teach`.

Effort: 9 replacements in 5 files.

### P0. `pass` is both a routine and a success

`pass` appears 25 times and `passes` 6 times. It means two different things:

- A traversal or procedure: `## Pass` in `maintain-formal-verification-skill` and `maintain-verification-skill`, `Live pass`, `the whole pass`, `a Coyote pass`, `a Spin pass`, `a mining pass`, `in one pass`.
- A check that succeeds: `the check passes`, `if the test still passes`, `a pass covers the model or the bound`.

The first sense is used in at least six skills. The second is used everywhere else. A reader cannot tell from `the pass` whether it is a run or a success.

Fix: use `routine` for a named sequence, `run` for one execution, and `pass` only as a verb or a success result. Rename the `## Pass` sections to `## Routine`. Replace `Live pass` with `Live run`. Replace `a Coyote pass` with `a Coyote run`.

Files: `maintain-formal-verification-skill`, `maintain-verification-skill`, `automate-me`, `how`, `statechart`, `statechart-spin`.

Effort: 15 edits.

### P0. Skill references use three syntaxes

There were 14 slash references in 7 skills. The repo README teaches `@statechart`, and `hitl-mode` uses `@hitl-mode`. The bodies used `/statechart`, `/create-verification-skill`, and `/maintain-verification-skill`, which is the old Cursor command form.

Resolved in this pass. Every slash reference now uses `@name` for loading or `` `name` `` for an internal reference. The checker no longer reports a slash violation.

### P0. `state` is a noun and a reporting verb

`state` is a core noun in this repo: state machine, state directory, invalid state, shared state. It is also an imperative verb in at least seven places:

- `State the decision` in `hitl-mode`.
- `State the property` and `State what is verified` in `create-formal-verification-skill`.
- `state the harm` in `maintain-formal-verification-skill`.
- `State the iteration budget` in `statechart-coyote`.
- `State the depth and memory budgets` in `statechart-spin`.
- `state what the model leaves out` in `statechart-tla`.

The verb sense never appears as a heading, so a reader has to resolve it from context every time.

Fix: use `say` or `name` for the verb. Reserve `state` for the noun. `Name the limiter` and `Say what changed` are already the house style.

Effort: 7 edits. Soft rule, not in the hard check.

### P0. Verification verbs overlap

| Term | Count | Canonical use |
|---|---:|---|
| `check` | 56 | One comparison or execution that can pass or fail |
| `verification` | 40 | The discipline or a project-local skill |
| `test` | 25 | An automated check of code behavior |
| `verify` | 16 | Establish a claim by observing the real thing |
| `proof` | 15 | Formal proof only |
| `confirm` | 8 | Repeat a check to remove doubt |
| `prove` | 7 | Formal proof only |
| `validate` | 1 | Reject malformed data at a boundary |

The canonical umbrella `verify` appears one quarter as often as `check`. Two uses are actively misleading:

- The old `principle-prove-it-works`, now `principle-verify-it-works`, meant "run the feature and read the value", not "prove a theorem". Its body already says `Verify every output`.
- `create-verification-skill` says `prove UI/CLI/service behavior` and `proves it works`, but the skill drives the app and captures evidence. That is verification, not proof.
- `create-verification-skill` also says `a cleanup that eats the proof` when it means evidence.

Fix: adopt the five-way split in `LANGUAGE.md`. Keep `prove` and `proof` for formal methods. The principle is now `principle-verify-it-works`, and the old name is retired.

### P0. Headings drift from the repo's own rule

`unslop` rule 17 says sentence case headings. Sixteen skills used Title Case:

- Fourteen principles, all except `principle-sequence-verifiable-units`, which was already sentence case.
- `socratic-tutor`: `Socratic Tutor`.
- `ubiquitous-language`: `Ubiquitous Language`.

Every other skill used sentence case. The principle names are also lowercase skill names, so the Title Case H1 was a second spelling of the same thing.

Resolved in this pass. All 16 H1s are sentence case, including the renamed principle.

### P0. The corpus breaks its own unslop rules

- There were 31 em dashes in 6 skills: `maintain-verification-skill` 11, `socratic-tutor` 9, `statechart` 5, `create-verification-skill` 4, `statechart-coyote` 1, `statechart-spin` 1. This pass removed all of them, plus one in the `create-verification-skill` description that the checker does not scan.
- 41 semicolons remain in 10 skills. `technical-writing` says use periods. This is still a soft failure.
- `create-verification-skill` uses `scaffolding`, which `unslop` rule 26 lists as an abstract metaphor noun.
- `bro` uses `simply`, which `technical-writing` bans in procedures.

The banned-word hits in `unslop` and `technical-writing` are mentions, not uses. The checker should ignore quoted rule lists. The real hits are the two above.

Fix: the em dashes are gone. The two banned words and the semicolons remain for the term pass.

### P1. Skill taxonomy is undefined

`skill` appears 108 times, `agent` 21, `mode` 17, `engine` 14, `base` 13. The corpus also uses `leaf skill`, `verify skill`, `project-local skill`, `generated skill`, and `child`. None are defined.

- `leaf skill` appears in `hitl-mode` and `README.md`. It means a principle.
- `verify skill` appears 9 times in 3 skills. It means a verification skill.
- `child` appears in `maintain-verification-skill` for a subagent.
- `generated skill` and `project-local skill` are used for the same thing.

Fix: use the seven-term taxonomy in `LANGUAGE.md`: skill, mode skill, principle, base skill, engine skill, project-local skill, verification skill. Replace `leaf` with `principle`, `verify skill` with `verification skill`, and `child` with `subagent`.

### P1. Evidence words overlap

`evidence` 32, `result` 22, `output` 16, `proof` 15, `artifact` 4. The corpus uses `proof` for captured evidence in `create-verification-skill`, `artifact` for the running product in `real artifact`, and `evidence` for everything else.

Fix: `evidence` is the captured observation. `artifact` is a file or object produced by a run. `proof` is formal only. `result` is the outcome of one run. Replace `real artifact` with `the real thing`, and `eats the proof` with `destroys the evidence`.

### P1. `drift` has two meanings

`drift` appears 14 times. Thirteen are the maintain-family sense: a description that no longer matches the code. One is machine variance in `benchmark-checklist` line 25: `caches, and drift favor neither`.

Fix: use `variance` for run-to-run spread. Keep `drift` for stale descriptions. This is a one-line edit and it protects the strongest term in the maintenance skills.

### P1. Description grammar is uneven

The corpus uses four shapes:

- `Generate a project-local verification skill... Use for /create-verification-skill...`
- `Apply when...`
- `Use when...`
- `Systematically test... Load after the statechart base skill. Use for...`

Each family is internally consistent, but the trigger phrase varies between `Use for`, `Use when`, `Apply when`, and a bare `when` clause. The slash references also leak into descriptions.

Fix: use the four family patterns in `LANGUAGE.md`. Capability: `what. Use for trigger.` Principle: `Apply when precondition. Rule.` Mode: `what. Load with @name.` Engine: `what. Load after the statechart base skill. Use for trigger.`

### P1. Statechart `rule` is undefined against `property`

`statechart-tla` uses `rule` 27 times for the operator-facing statement, `property` 21 times in the formal skills, and `invariant` 5 times. The TLA+ skill writes each rule as an `INVARIANT`, but never says that a rule is a property or that every rule maps to one.

Fix: define the mapping in `LANGUAGE.md`, which it now does: a rule is the plain-language statement of a property, and an invariant is a property over every reachable state. Say which one in the hand-off.

### P2. Code container nouns are mostly stable

`code` 101, `repo` 18, `project` 11, `codebase` 5, `repository` 2, `checkout` 3, `workspace` 2. The split is mostly correct: repo for the git repository, project for the product, codebase for the source tree. `checkout` and `workspace` are rare enough to leave alone, but define them so they do not grow.

### P2. Task, prompt, and request

`description` 10, `task` 4, `prompt` 4, `request` 3. `sharpen` uses all of them correctly: the task is the work, the prompt is what the agent receives. The risk is low. Define the split in `LANGUAGE.md`, which it now does.

### P2. Frontmatter name mismatch

`hitl-mode` has `name: Human in the loop`. Every other skill has a kebab-case name that matches its directory. If the Agent Skills format requires the name to match the directory, this is invalid. Set `name: hitl-mode`. Also remove the unnecessary quotes around `socratic-tutor`.

### P2. `verified-unreachable` is ambiguous

`maintain-verification-skill` uses `verified-unreachable` for a feature that was confirmed unreachable. That reads like a fourth outcome next to `clean`, `changed`, and `blocked`, and `verified` collides with the formal sense. Rename it `unreachable` and keep the prerequisite in the report.

## Measured variant groups

Counts are body prose only. Descriptions are excluded here and included in the keyword counts above.

| Family | Top forms |
|---|---|
| Person noun | user 73, operator 19, reader 8, human 7, person 3, users 2, learner 1 |
| Verify | check 56, verification 40, test 25, verify 16, proof 15, checks 14, confirm 8, prove 7 |
| Finding | bug 22, drift 14, fails 12, failure 11, failed 8, gap 7, findings 5 |
| Evidence | evidence 32, result 22, output 16, proof 15, artifact 4, results 2, artifacts 2 |
| Work item | question 18, questions 15, description 10, task 4, instructions 6, goal 6, prompt 4, request 3 |
| Code container | code 101, repo 18, project 11, codebase 5, checkout 3, workspace 2, repository 2 |
| Skill kind | skill 108, agent 21, mode 17, engine 14, skills 13, base 13, subagent 5 |
| Run | run 81, pass 25, runs 23, session 10, passes 6, iteration 2 |
| Report | state 65, say 34, report 24, states 23, tell 15, hand off 7, present 4 |
| Change | change 44, fix 27, changed 16, changes 11, update 11, edit 10, diff 6 |
| Measure | number 12, performance 6, measured 5, benchmark 2, measure 2, metric 1 |
| Formal | model 42, property 21, verifier 8, theorem 7, invariant 5, checker 5 |

## Keyword fingerprints

The six most distinctive terms per skill after removing corpus-wide common words. Use these to check whether a skill is about what its label says.

| Skill | Distinctive terms |
|---|---|
| `automate-me` | skill, prose, skills, user, conventions, mining |
| `benchmark-checklist` | limiter, faster, range, number, side, vet |
| `bro` | restate, jargon, message, human, speak, coherently |
| `create-formal-verification-skill` | property, verification, tool, skill, agent, tell |
| `create-verification-skill` | app, cleanup, drive, launch, seed, skill |
| `hitl-mode` | checkpoint, principles, checkpoints, irreversible, fork, artifact |
| `how` | explore, mental, codebase, architecture, senior, explains |
| `maintain-formal-verification-skill` | verification, property, commit, changed, code, check |
| `maintain-verification-skill` | feature, drift, drive, map, app, source |
| `principle-attack-the-premise` | premise, fixes, share, gate, failures, failed |
| `principle-boundary-discipline` | types, boundary, framework, pure, apis, business |
| `principle-encode-lessons-in-structure` | instruction, structural, encode, notice, metadata, lessons |
| `principle-encode-the-domain` | branches, encode, domain, invalid, instead, unrepresentable |
| `principle-exhaust-the-design-space` | side, facing, competing, exhaust, space, experience |
| `principle-explain-the-number` | number, eval, spread, noise, limiter, result |
| `principle-fix-root-causes` | legitimate, fault, handle, place, fix, symptom |
| `principle-foundational-thinking` | structures, types, actors, data, core, logic |
| `principle-laziness-protocol` | solves, smallest, diff, problem, evaluating, abstractions |
| `principle-make-operations-idempotent` | previous, wherever, converge, temporary, run, stopped |
| `principle-verify-it-works` | inspect, compiles, actual, script, output, feature |
| `principle-separate-before-serializing-shared-state` | shared, object, key, might, structurally, writer |
| `principle-sequence-verifiable-units` | units, similar, verifiable, edits, order, work |
| `principle-subtract-before-you-add` | validators, stub, simpler, speculative, remove, redundant |
| `principle-test-behavior-not-implementation` | test, implementation, behavior, internals, interface, assertion |
| `reframe` | description, words, teach, expert, neighboring, solved |
| `sharpen` | prompt, bigger, experiment, task, deeper, sharpen |
| `socratic-tutor` | subskill, user, level, topic, teach, socratic |
| `statechart` | engines, engine, lean, contract, node, concurrency |
| `statechart-coyote` | coyote, schedule, replay, coyotes, scheduling, budget |
| `statechart-lean` | lean, lemma, plain-english, unproven, tactic, edges |
| `statechart-spin` | ltl, spin, trail, event, model, replay |
| `statechart-tla` | chart, tlc, rule, arrow, states, tla |
| `teach` | diagram, draw, part, deeper, works, person |
| `technical-writing` | link, sentence, taxis, developer, word, words |
| `ubiquitous-language` | glossary, adr, scenarios, term, ubiquitous, language |
| `unslop` | bold, cut, period, colon, verb, dashes |
| `why` | inferences, record, regressions, postmortems, data-backed, thresholds |

Two fingerprints reveal a label problem. `teach` is labeled "teach through `how` and `why`", but its distinctive words are `diagram`, `draw`, `person`, and `part`. That is accurate to the skill body, which spends a lot of text on diagrams. `unslop` is labeled "cut AI tells", but its distinctive words are punctuation and formatting terms. That is accurate too: the skill is a catalog of mechanical tells. Neither is drift, but both show that the label is broader than the body.

## What is not drift

- `reader` and `learner` are sub-roles for the person reading a document or learning a topic. Keep them, but do not use them as synonyms for the user in decisions.
- `harness` and `app surface` are concrete domain terms in verification. `unslop` rule 26 bans them as metaphors, but here they name real objects. The base should whitelist them.
- `one`, `every`, and `never` are the house voice. The corpus says one unit, every case, never claim. That is coherent and worth keeping.
- `chart` is domain-specific to statechart. 32 uses in 4 skills is concentration, not drift.
- `model` is a formal model in 42 of 47 uses. The few AI-model uses in `automate-me` are clear from context. Define `AI model` once.
- The principle descriptions all start with `Apply when`. That is a family pattern, not a synonym failure.
- `rule` in `statechart-tla` is a deliberate plain-language layer for the operator. It needs the property mapping, not deletion.

## Alignment plan

**Phase 0, decisions made.**

1. `operator` is a defined statechart role. The base defines it, and `reframe` now uses `user`.
2. `principle-prove-it-works` is now `principle-verify-it-works`.
3. Headings are sentence case.

**Phase 1, safe formatting, done.** All 16 H1s, 14 slash references, and 32 em dashes are fixed. The check fell from 49 to 14.

**Phase 2, term pass, remaining.** Replace 9 human and person uses, 3 `verify skill`, 2 `real artifact`, 2 `pass` nouns, and 1 `leaf skill`. Then apply the evidence nouns, `variance` for benchmark drift, the description patterns, the rule/property mapping, and the code container split.

**Phase 3, P2.** Task/prompt/request, `name: hitl-mode`, and `verified-unreachable`.

**Target.** `node language/analyze.mjs --check` exits 0. The manual score in `LANGUAGE.md` is 22 or higher for every skill. The 41 semicolons are a separate soft pass.

## Re-run

```sh
node language/analyze.mjs
node language/analyze.mjs --check
```

`--check` exits 1 while a hard-rule violation remains. It currently reports 14. To change a label, edit `language/labels.json` and re-run. To change a canonical term, edit `language/LANGUAGE.md`, then update the checker in `language/analyze.mjs` so the rule and the base stay in step.

The checker covers the rules that can be detected without judgment: person nouns, em dashes, heading case, slash references, `real artifact`, `verify skill`, `leaf skill`, and `## Pass`. It does not cover `state` as a verb, `pass` in the statechart engines, or the description patterns. Those stay in the manual score. `operator` is allowed in skills whose names start with `statechart`.
