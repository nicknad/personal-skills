# ADR 0004 — Version 3: advisor and generator are two products with one seam

Date: 2026-12-03
Status: proposed

## Context

"A skill that takes concurrency .NET code, evaluates what Coyote can test,
and implements the tests" is two deliverables: a **testability advisor**
(what can be tested, what must be refactored or doubled) and a **test
generator** (writes the harnesses). The handoff built neither: its Coyote
adapter runs tests the operator already wrote.

## Measured evidence

**Advisor** (Roslyn, syntax-only so it runs over unbuildable repos):
- Runs over the fixture (9 types), Nito.AsyncEx (59 files), Foundatio
  (324 files) without building any of them.
- Hand-labeled 21-type product-code sample: ready-class precision 16/16,
  recall 16/16 — with the honest caveat that the labels check the same
  surface properties the advisor reads; the true disagreements found:
  thread-based types (AsyncContext, AsyncContextThread) misfiled as
  needs-seam instead of not-testable; records/interfaces/DI-builders and
  the repos' own test files need an explicit n/a class the prototype
  lacks.
- The advisor's fixture predictions are *confirmed by execution*: every
  "ready" type it found is exactly one the Coyote runs below drive.

**Generator** (descriptor → complete `[Test]` class, no hand edits):
- Known-bug fixture (FaultyWorkerService): both generated assertions
  catch it (P1, P2).
- 3 injected mutants (ignore-optimistic-reject, drop-the-critical-section,
  stale-publish): **3/3 killed** (7 of 8 generated assertions fire; the
  non-firing one — P2 on the no-lock mutant — is semantically correct:
  that mutant keeps P2).
- Clean target (SerializedWorkerService): 0 bugs in 100 iterations × 2
  assertions — no false positives.
- Operational lesson measured the hard way: an **unrewritten assembly
  produces a spurious deadlock "bug" on the first iteration** — every
  generated-test run must assert the rewrite step and fail loudly when
  Coyote prints "Assembly is not rewritten for testing."
- Not yet measured: Stryker.NET full mutation testing (the 3 mutants are
  hand-injected, realistic but small); reviewer-time advisor-vs-assisted
  comparison; flakiness beyond 100 iterations.

## Decision

Keep the two products separable but shipped together: the advisor's JSON
is the generator's input descriptor, so the pipeline is
code → seams → classification → generated harness → Coyote run → verdict.
The generator generates only for `coyote-ready` seams; everything else
gets the advisor's refactoring/double instructions instead. Never present
a `needs-seam` classification as "untestable".

## Consequences

- The doubles remain the trust boundary: generated tests check the code's
  use of the seams, never the real stores (the handoff's example README
  says this; the generator inherits it).
- Stryker and multi-repo advisor baselines are the first follow-up
  measurements; until then the mutation number is 3/3 on hand-injected
  bugs, not a general score.
- The unrewritten-assembly failure mode becomes a checklist item for the
  handoff's `adapters/coyote/run.ts` (it currently checks for "Found N
  bug" but should also fail on the not-rewritten warning).
