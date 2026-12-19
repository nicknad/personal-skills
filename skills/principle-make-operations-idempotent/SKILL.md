---
name: principle-make-operations-idempotent
description: "Apply when designing commands, lifecycle steps, or processing loops that run amid crashes, restarts, retries, and concurrent workers. Separate retry-safe idempotence from crash-consistent atomicity, and converge to the same end state regardless of partial prior runs."
disable-model-invocation: true
---

# Make operations idempotent

Design every state-changing operation to converge to the correct state however many times it runs and wherever the previous run stopped. Separate idempotent and retry-safe behavior (repeating a completed operation has no extra effect) from crash-consistent and atomic behavior (all-or-nothing commit).

Derive each step from the state that exists, not from what the previous run meant to do. Read the current state, compare it to the goal, and apply only the difference. Store a durable intent record or write-ahead log (WAL) entry when needed, and use an idempotency key, transactional outbox, or durable execution for external effects.

Anything a run leaves behind (a lock, a temporary file, a half-written record, a claimed job) must be recognizable as safe or stale by the next run, by evidence that holds wherever the previous run could have stopped. Use a lease with expiry and a monotonic fencing token for claimed work. Write to a temporary path, fsync, then atomically replace the final path with fsync ordering. A reconciliation loop or controller compares current state to the goal and applies only the difference; use a compensating transaction for multi-step sagas.

The test: what happens if this runs twice, or if the previous run crashed at every possible point? If the answer depends on what was left behind, add a reconciliation loop, lease expiry, or fencing.
