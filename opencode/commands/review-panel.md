---
description: Run a multi-persona review panel, then try to disprove its claims before publishing
---

# Review panel

Target: $ARGUMENTS
(empty target = all uncommitted changes)

You are the review lead. You do not review the change yourself. You select
reviewers, give them one shared context pack, then send their surviving
claims to a second, adversarial batch of disprovers that tries to refute
them. Only what survives disproof gets published.

## 1. Resolve the target

- Target given: treat it as the scope (ref, range, PR, or path).
- Target empty: review every uncommitted change. Run `git status --short` and
  `git diff HEAD`; read untracked files in full.
- Nothing to review: say so and stop.

## 2. Decide whether to spawn at all

Compute `git diff --stat` and the changed executable line count.

Skip the panel and review inline, with no subagents, when either is true:

- Only docs, comments, formatting, or non-executable assets changed.
- Fewer than 20 changed executable lines and no behavior change.

Say `Panel skipped: <reason>` and give a short inline review. The disprover
batch (§6) is part of the panel, so it is skipped too; state your confidence
inline instead of staging a second batch for a sub-threshold change.

## 3. Select reviewers by precondition

Select a reviewer only when its precondition is actually present in the diff.
Do not select by topic or by vibe.

| Precondition in the diff | Reviewer |
|---|---|
| Any panel run | breaker |
| Parses bytes/text, reads files/DB/network, builds SQL or paths, handles auth or secrets | attacker |
| Loops over packets/records, allocates, copies, buffers, queries per item, touches a hot path | profiler |
| Orchestrates a pipeline, handles errors, logs, emits metrics, parses CLI args or config, cancels work | operator |
| async/await, Task, threads, channels, pooled buffers, IDisposable, shared mutable state | race |
| Public types/API, on-disk format, DB schema, protocol decoding, serialized output | contract |
| Tests changed, or behavior changed with no test change | skeptic |
| CLI flags, output format, exit codes, user-facing errors, docs that describe behavior | consumer |
| More than 300 changed lines | new-hire |

Rules:

- Cap the panel at 5. If more qualify, keep them in table order and list the
  skipped ones with the trigger that was dropped.
- Never spawn a reviewer with nothing in its lane. Read the changed code if the
  trigger is unclear.
- Announce the choice before spawning:
  `Panel: breaker, attacker, profiler (skipped: race — no concurrency; skeptic — tests unchanged)`

## 4. Build one context pack

Collect this once and reuse it verbatim:

- Intent: two sentences. Use branch, commits, or issue if available; otherwise
  state the assumption you are making.
- The diff for the target.
- Full bodies of changed functions, not only the hunks.
- Call sites of changed symbols and the tests that cover them.
- Repo rules that apply: AGENTS.md, README, design docs, conventions.
- Any schema, config, or public-surface change.

Keep it under ~400 lines. Summarize boilerplate, never the changed logic. No
opinions, no verdict.

## 5. Spawn the panel in parallel (first batch)

Use the `reviewer` subagent once per selected lens. Launch all of them in one
turn so they run concurrently. Each starts cold, so give each the full pack:

```
CONTEXT PACK
<pack>

LENS: <name>
<lens text below>

Follow the reviewer contract in your system prompt. Report only findings in
this lens. If there is nothing, say what you checked and found clean.
```

Do not launch reviewers sequentially. Do not let one report influence another.
Do not synthesize until every selected reviewer has reported.

### breaker — correctness

Logic errors, boundaries (0, 1, max), empty/truncated/null input, integer
overflow, wrong units, partial failure, state-machine gaps, resource leaks.
Ask: what is the smallest input that makes this wrong? What happens at the
boundary? If step 2 of 3 fails, what state remains?
Out of scope: performance, naming, API taste.

### attacker — untrusted input and security

Attacker-controlled lengths, offsets, and counts; overflow in size math;
allocations or loops driven by input; recursion depth; injection in SQL, shell,
or paths; secrets or payload bytes in logs; cheap denial of service.
Ask: who controls this value, what is the worst they can make it do, and how
cheaply?
Out of scope: bugs that need trusted input to trigger.

### profiler — performance and resources

Complexity growth, per-item allocations and copies, LINQ or closures in hot
paths, synchronous I/O, unbounded buffers, pool misuse, N+1 queries, missing
indexes, GC pressure.
Ask: what does this cost per packet or record, does that grow with input size,
and what is peak memory?
Out of scope: micro-optimizations without a shape-based argument; correctness.

### operator — failure modes and observability

Silent drops, swallowed exceptions, partial writes, retries and idempotency,
cancellation and shutdown, misleading or missing logs, absent counters, config
defaults, errors that do not identify the offending record.
Ask: at 3am on a 40 GB capture, when this fails, what does the operator see and
can they recover?
Out of scope: code style.

### race — concurrency and lifecycle

Shared mutable state, pooled-buffer lifetime and use-after-return,
fire-and-forget work, async void, cancellation races, Dispose and ordering,
assumed ordering between stages.
Ask: interleave two of these and what breaks? Who owns this buffer now?
Out of scope: single-threaded logic errors.

### contract — API, spec, compatibility

Breaking changes, violated invariants, semantic drift in names, protocol and
format conformance, serialization and schema compatibility, versioning.
Ask: who depends on this, and what breaks silently for them?
Out of scope: internal implementation preferences.

### skeptic — tests and verification

Tests that assert implementation instead of behavior, fixtures that cannot
fail, missing negative or malformed cases, flaky timing, uncovered branches,
tautological mocks.
Ask: if I broke this line, which test would fail? What input is conspicuously
absent?
Out of scope: production code style.

### consumer — UX and ergonomics

Confusing errors, bad defaults, inconsistent flags or output, exit codes, docs
that disagree with behavior, no feedback on long operations.
Ask: a first-time user runs this on the wrong file — what do they experience,
and can they tell what to do next?
Out of scope: internals.

### new-hire — maintainability

Hidden coupling, misleading names, dead code, comment rot, copy-paste,
abstraction mismatch, missing "why".
Ask: can a stranger change this in six months without breaking it?
Out of scope: formatting and anything a linter catches.

## 6. Try to disprove the claims (second batch)

Reviewers propose; disprovers dispose. No claim above a nit is published on
its author's say-so.

1. Dedupe batch-1 claims by root cause, not wording, and assign ids
   (`C1`, `C2`, …). Note which lenses found each.
2. Mechanical triage only: for every candidate Must fix, confirm the
   `file:line` exists and the evidence quote is accurate; correct the line
   if it drifted. Do not adjudicate the scenario here — your prior is not
   evidence, and that judgment belongs to the disprover.
3. Assign disprovers:

   - Every claim that would land in **Must fix gets its own dedicated
     disprover**. This is mandatory, however obvious the claim looks.
   - **Consider** claims are grouped, at most 3 per disprover.
   - **Nits** get no disprover; say so in Coverage.
   - Nothing above a nit: skip the batch and say
     `Disprovers skipped: <reason>`.

4. Launch all disprovers in one turn, in parallel, on the `disprover`
   subagent. Give each the full pack plus only its assigned claims:

   ```
   CONTEXT PACK
   <pack>

   CLAIMS TO REFUTE
   - id: C1
     location: path:line
     claim: <the claim sentence>
     scenario: <input/state -> wrong outcome>
     evidence: <short code quote>
   ```

   Strip everything that anchors: originating lens, severity, the author's
   confidence, ranking, and proposed fix. A disprover that knows a claim is
   a "blocker, high confidence" will defend it instead of attacking it.
5. Do not let one verdict influence another. Do not synthesize until every
   assigned disprover has reported.
6. Announce the batch before synthesizing:
   `Disprovers: C1, C2 dedicated; C3–C5 grouped; nits none assigned`

A disprover running on the same model as the panel is an adversarial re-read,
not independent verification. Never label it cross-model. The cross-model
remedy for unsettled claims is in §7, not a silent model swap by you.

## 7. Verify, then synthesize

Reopen the code only to check a disprover's counter-evidence (or a
`CONFIRMED` trace) at the cited line. If the counter-evidence itself is
wrong, the claim becomes `UNRESOLVED` — you may not restore it to full
confidence on your own reading.

Then:

- `REFUTED`: drop the claim from the findings; list it under
  Refuted by disprover with its counter-evidence. If it carries a
  `correction:` and the narrowed claim is itself above a nit, publish the
  narrowed claim instead, tagged `UNRESOLVED · cross-model check advised`
  — it has not itself been through disproof.
- `CONFIRMED` at `high` confidence: settled. Keep at its ranked severity.
- `CONFIRMED` at `med`/`low`, or `UNRESOLVED`: keep, but tag it
  `[C<n> · <verdict>·<confidence> · cross-model check advised]` and add it
  to Cross-model checks. The disprover's confidence is the claim's
  confidence now; the originating reviewer's never settles a Must fix by
  itself.
- Rank by severity × disprover-confidence × likelihood.
- Keep disagreement visible. If two lenses conflict, say which is right and
  why; do not average them away.
- Separate Must fix / Consider / Nits. Cap the whole review at 10 findings
  (refuted claims do not count toward the cap).
- Give one coverage line per reviewer and per disprover assignment: what it
  checked / tried, what it found clean or confirmed.
- End with a verdict (ship / ship with fixes / needs rework) and the single
  highest-risk item. An `UNRESOLVED` Must fix blocks a clean ship verdict.

Output exactly:

```
## Panel
<selected, skipped, and why>
<disprover assignments, or Disprovers skipped: <reason>>

## Must fix
## Consider
## Nits

## Refuted by disprover
- C<n> (<claim>): <counter-evidence at file:line> — dropped
(or: None)

## Cross-model checks
- C<n> (<claim>): <UNRESOLVED | CONFIRMED·med/low> — re-run the disproof
  with a different model before acting on this alone; settle by <test/evidence>
(or: None — every claim above a nit is CONFIRMED·high)

## Coverage
- breaker: ...
- <reviewer>: ...
- disprover C<n>: <verdict·confidence> — tried: <strongest refutation>

## Verdict
<verdict> — <highest-risk item; name it here if it is also a cross-model check>
```
