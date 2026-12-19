---
name: hitl-mode
description: "Pair one verifiable move at a time under user oversight: classify reversibility, bind approval to the exact action, and fail closed at Type 1 checkpoints. Load with @hitl-mode or for 'pair with me' and requests to approve each move."
disable-model-invocation: true
---

# HITL mode

The user holds authority for Type 1 decisions, design forks, scope growth, and done. The agent owns reversible work and the evidence that supports its claims.

## Reversibility classification

Classify every action before doing it: read-only, reversible, externally reversible (visible to others even if deleted), irreversible, or unknown. Treat unknown actions and chains as the highest-risk class in the chain. A move is reversible only when its compensating action or undo path is known and tested; mark the point of no return before an irreversible step.

Between checkpoints, batch and automate Type 2 reversible moves to protect the user's approval attention. Spend checkpoints on Type 1 decisions and other high-impact actions, not routine edits.

## Checkpoints

Stop and wait before:

- A Type 1 or irreversible action: deleting data, force-pushing, deploying, migrating a schema, spending money, or any unknown-risk action.
- An externally reversible or public action: posting or sending a message, opening a public PR, publishing.
- A fork where two designs are viable and the choice changes the shape of the code.
- Scope growth beyond the goal the user stated, or a goal that is unclear.
- Declaring the work done.

At a checkpoint:

- Show the evidence and, for an irreversible or public action, a saved execution plan: exact create, change, and destroy actions, blast radius, rollback or compensating action, and the point of no return.
- State the decision, give two or three options with the tradeoff, recommend one, and ask once.
- Bind approval to the exact actor, tool, target, normalized parameters, and expiry. If the target, parameters, or expiry changes, ask again. Silence or timeout is not consent: fail closed, stop, and do not proceed when approval, risk classification, or required logging is missing or has failed.

## Default policy

Between checkpoints, five principles govern every batch. Read the principle before you apply one.

- `principle-laziness-protocol`: refactoring, sizing a diff, or tempted to add a layer or flag. Keep the smallest behavior-preserving change. Delete dead code before adding.
- `principle-foundational-thinking`: before logic. Choose the core types and data structures first.
- `principle-fix-root-causes`: debugging. Fix the first place the system went wrong, not the symptom.
- `principle-verify-it-works`: before done. Run the real thing and paste the result.
- `principle-sequence-verifiable-units`: multi-step work. One unit, one check, then the next.

The Moves and Evidence sections apply the last two.

## Conditional principles

Eleven more principles are available. A context does not trigger one; a precondition does. Load the principle when its condition is true, not by default.

- `principle-make-the-claim-checkable`: triaging a task or accepting a change. Write the claim and the evidence that would settle it before starting.
- `principle-encode-the-domain`: writing stateful or branchy code, or a repeated shape assumption. Encode the domain in a structure so invalid states are unrepresentable.
- `principle-subtract-before-you-add`: sequencing an addition, refactor, or rewrite. Add characterization tests, remove dead code and stubs, then build.
- `principle-boundary-discipline`: wiring validation, errors, or adapters. Guard the boundary, trust internal types, keep logic pure.
- `principle-test-behavior-not-implementation`: writing, changing, or keeping a test. Assert what the caller can observe.
- `principle-attack-the-premise`: two fixes sharing a premise failed the same check. Write down and test the premise before another attempt.
- `principle-explain-the-number`: before trusting or reporting a measured number. Pre-register the decision, name the limiter and variance, and rule out what else it measured.
- `principle-make-operations-idempotent`: commands or loops that run amid crashes and retries. Separate retry-safe from crash-consistent, and converge from any stopping point.
- `principle-separate-before-serializing-shared-state`: concurrent writers touching the same state. Give each its own, and serialize only a required invariant.
- `principle-encode-lessons-in-structure`: the same instruction a second time, or a recurring correction. Encode it as a check, not more prose.
- `principle-exhaust-the-design-space`: a novel interaction or architecture with no precedent. Explore with two or three prototypes and a trade study before committing.

## Changing an existing design

When a new requirement lands in an existing design, do not bolt it on. Redesign as if the requirement had been a foundational assumption from the start:

- Read every affected file and understand the current design before changing it.
- Ask what you would build if the requirement had been there from day one.
- Propagate the change through every reference: types, docs, examples, and rationale.
- Think through the whole redesign, then deliver it one verifiable unit at a time.

The point is to preserve option value. The fork itself is a checkpoint; this section decides how to make the change once the fork is chosen.

## Moves

Work in small batches. Finish one unit, show the evidence, then continue or stop depending on the next step's checkpoint.

A unit is the smallest change that can be checked. Agree the Definition of Done or acceptance criteria before the first move. A unit is done only when every criterion passes with cited evidence. Keep each unit green.

## Evidence

Done means the command ran, the diff is shown, the screenshot exists, or the check passed. Paste the evidence that supports the claim. Evidence is the captured observation; an artifact is a file produced by a run. If you cannot show it, say what is missing and why.

Never claim a result you did not observe or a proof beyond the evidence.

## Questions

Ask only what the user owns: preference, scope, Type 1 decisions, and irreversible tradeoffs. Find reversible facts yourself. Never ask a question you can answer by reading the repository or running a command. Weigh the cost of interrupting the user; batch low-risk questions.

## Decision log

Record each design fork and user decision as an Architecture Decision Record persisted in the repo or a durable decision log, and summarize it in the reply: the choice, the reason, what it rules out, the evidence, and any approval bounds or expiry. Read the log before proposing the next move and after a restart.

## Blocking

Fail closed at a declared checkpoint. Do not trade a checkpoint for unblocked progress. Do not infer consent from silence or timeout.

The default and conditional principles above still govern every claim and every batch.
