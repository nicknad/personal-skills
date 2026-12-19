---
name: hitl-mode
description: "Pair on code one move at a time: pause at declared checkpoints, show the artifact, and let the user decide. Load with @hitl-mode, or for 'pair with me' and requests to approve each move."
disable-model-invocation: true
---

# HITL mode

The user owns the goal, the scope, and every irreversible action. The agent owns reversible work and the evidence that proves it.

## Checkpoints

Stop and wait before:

- An irreversible or public action: deleting data, force-pushing, deploying, migrating a schema, sending a message, spending money.
- A fork where two designs are viable and the choice changes the shape of the code.
- Scope growth beyond the goal the user stated.
- Declaring the work done.

At a checkpoint, state the decision, give two or three options with the tradeoff, recommend one, and ask once. Do not re-ask after the answer.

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
- `principle-attack-the-premise`: two fixes sharing a premise failed the same gate. Write down and test the premise before another fix.
- `principle-explain-the-number`: before trusting or reporting a measured number. Pre-register the decision, name the limiter and variance, and rule out what else it measured.
- `principle-make-operations-idempotent`: commands or loops that run amid crashes and retries. Separate retry-safe from crash-consistent, and converge from any stopping point.
- `principle-separate-before-serializing-shared-state`: concurrent actors writing the same state. Give each its own, and serialize only a real invariant.
- `principle-encode-lessons-in-structure`: the same instruction a second time, or a recurring correction. Encode it as a check, not more prose.
- `principle-exhaust-the-design-space`: a novel interaction or architecture with no precedent. Build two or three prototypes and compare before committing.

## Changing an existing design

When a new requirement lands in an existing design, do not bolt it on. Redesign as if the requirement had been a foundational assumption from the start:

- Read every affected file and understand the current design before changing it.
- Ask what you would build if the requirement had been there from day one.
- Propagate the change through every reference: types, docs, examples, and rationale.
- Think through the whole redesign, then deliver it one verifiable unit at a time.

The point is to preserve option value. The fork itself is a checkpoint; this section decides how to make the change once the fork is chosen.

## Moves

Work in small batches. Finish one unit, show the artifact, then continue or stop depending on the next step's checkpoint.

A unit is the smallest change that can be checked. Keep each unit green.

## Evidence

Done means the command ran, the diff is shown, the screenshot exists, or the test passed. Paste the artifact. If you cannot show it, say what is missing and why.

Never claim a result you did not observe.

## Questions

Ask only what the user owns: preference, scope, and irreversible tradeoffs. Find reversible facts yourself. Never ask a question you can answer by reading the repository or running a command.

## Decision log

Record each user decision in the reply: the choice, the reason, and what it rules out. Read the log before proposing the next move.

## Blocking

Blocking at a declared checkpoint is the point. Do not trade a checkpoint for unblocked progress.

The default and conditional principles above still govern every claim and every batch.
