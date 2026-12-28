# ADR format

An ADR records one decision, the constraints that forced it, the assumptions it rests on, and the evidence that supports them. Name the constraints before the decision.

## Location and numbering

ADRs live in `docs/adr/` and use sequential numbering: `0001-slug.md`, `0002-slug.md`, and so on. Create `docs/adr/` lazily, only when the first ADR is needed.

In a multi-context repo, the root `docs/adr/` holds system-wide decisions and each context's `docs/adr/` holds its own. Each directory numbers its own ADRs. Take the next number as one more than the highest number that ever existed in the directory. Scan current files and `git log --diff-filter=D --name-only -- docs/adr` so a deleted number is not reused. Use the context path in place of `docs/adr` for a context-specific log.

## Template

```md
# {Short title of the decision}

**Date.** {YYYY-MM-DD}

## Constraints

{The limits that rule out options, each with its source.}

## Assumptions

{Untested beliefs the decision depends on, each with a falsifier.}

## Evidence

{Observations that support the constraints and test the assumptions.}

## Decision

{We will ... Say why the choice meets the constraints and what it rules out.}

## Consequences

{What changes, what becomes harder, the cost to reverse, any approval bound or expiry, and the review trigger.}
```

One or two sentences per section is enough. The value is in recording that a decision was made and why, not in filling a page.

## Section rules

Write the sections in order. The decision follows the constraints, assumptions, and evidence.

### Constraints

A constraint is a fact the project cannot ignore: a requirement, a contract, a budget, a measured bound, a deadline, or a compliance rule. Cite where it comes from. Keep preferences, guesses, and the chosen solution out of this section.

### Assumptions

An assumption is an untested belief the decision depends on. For each one, state the falsifier: the observation that would show it is false. When Evidence records a test of an assumption, keep the assumption here and put the result under Evidence. If no test exists, mark the assumption unverified and name the check that would settle it.

### Evidence

Evidence supports each constraint and tests each assumption. Give an observation a reader can rerun or inspect:

- the command and its result
- the file path and line number
- the measurement, its method, date, and number
- the link to a test, run, document, or record

An assertion with no source is not evidence. If you did not check a claim, say so.

### Decision

Start with `We will` and state the choice. Explain how it meets the constraints and name what it rules out.

### Consequences

State what changes, what becomes harder, the cost to reverse, any approval bound or expiry, and the date or event that should trigger a review.

### Optional sections

Include an optional section only when it adds value. Most ADRs need none.

- **Considered options**: list a rejected alternative and why you rejected it, only when the rejection is worth remembering.

## Example

```md
# Postgres for the write model

**Date.** 2026-12-24

## Constraints

The payment contract (`docs/contracts/payment.md`, section 4.2) requires an order to survive a process crash between payment and fulfilment. The Q4 platform budget (`docs/plans/2026-q4.md`) freezes new database clients, and the fulfilment service reads Postgres (`src/fulfilment/store.ts:12`). The 2026-12 load test measured a write path peak of 400 orders per second (`benchmarks/load-2026-12.md`).

## Assumptions

Order volume grows less than threefold in the next year. Falsifier: the launch forecast projects more than 1,200 orders per second. Review when that forecast lands. The 2026-12 load test reflects peak traffic. Falsifier: monitoring records a higher peak before launch.

## Evidence

`node scripts/load-test/run.mjs --profile orders-peak` on 2026-12-18 wrote 412,000 orders in 1,000 seconds with 400 concurrent writers and zero lost rows (`benchmarks/load-2026-12.md`). The order handler is in `src/orders/write.ts:48`. The launch forecast is not available yet. Unverified: compare it with 1,200 orders per second when it lands. No production traffic has been observed above 400 orders per second. Unverified: check monitoring during the first launch week.

## Decision

We will store the write model in Postgres and publish domain events through an outbox table. We rule out a separate event store because it would add a second client to fulfilment and a second recovery path.

## Consequences

Every write commits to the order table and the outbox in one transaction. Moving to another write store means migrating both tables. Review the load-test assumption when the launch forecast lands.
```

## When a decision changes

The code says what the app does, and stays the source of truth for it. An ADR adds why. When the code moves on from an ADR, write a new ADR for the new decision, list the old approach under Considered options with why it was dropped, and delete the old ADR. Git keeps it. Also delete any ADR that fails the bar below.

## When to offer an ADR

All three of these must be true:

1. **Hard to reverse**: the cost of changing your mind later is meaningful
2. **Surprising without context**: a future reader will look at the code and wonder "why on earth did they do it this way?"
3. **The result of a real trade-off**: there were genuine alternatives and you picked one for specific reasons

If a decision is easy to reverse, skip it: you'll just reverse it. If it's not surprising, nobody will wonder why. If there was no real alternative, there's nothing to record beyond "we did the obvious thing."

### What qualifies

- **Architectural shape.** "We're using a monorepo." "The write model is event-sourced, the read model is projected into Postgres."
- **Integration patterns between contexts.** "Ordering and Billing communicate via domain events, not synchronous HTTP."
- **Technology choices that carry lock-in.** Database, message bus, auth provider, deployment target. Not every library: just the ones that would take a quarter to swap out.
- **Boundary and scope decisions.** "Customer data is owned by the Customer context. Other contexts reference it by ID only." The explicit no-s are as valuable as the yes-s.
- **Deliberate deviations from the obvious path.** "We're using manual SQL instead of an ORM because X." Anything where a reasonable reader would assume the opposite. These stop the next engineer from "fixing" something that was deliberate.
- **Constraints not visible in the code.** "We can't use AWS because of compliance requirements." "Response times must be under 200ms because of the partner API contract."
- **Rejected alternatives when the rejection is non-obvious.** If you considered GraphQL and picked REST for subtle reasons, record it. Otherwise someone will suggest GraphQL again in six months.
