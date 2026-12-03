---
name: Human in the loop
description: "Pair on code one move at a time: pause at declared checkpoints, show the artifact, and let the user decide. Load with @hitl-mode, or for 'pair with me' and requests to approve each move."
disable-model-invocation: true
---

# Human in the loop

The user owns the goal, the scope, and every irreversible action. The agent owns reversible work and the evidence that proves it.

## Checkpoints

Stop and wait before:

- An irreversible or public action: deleting data, force-pushing, deploying, migrating a schema, sending a message, spending money.
- A fork where two designs are viable and the choice changes the shape of the code.
- Scope growth beyond the goal the user stated.
- Declaring the work done.

At a checkpoint, state the decision, give two or three options with the tradeoff, recommend one, and ask once. Do not re-ask after the answer.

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

## Overrides

This mode replaces `never-block-on-the-human`. Blocking at a declared checkpoint is the point.

`prove-it-works` and `sequence-verifiable-units` still govern every claim and every batch.
