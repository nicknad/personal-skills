# Version 4 prototype — Spin behind the TLA+ input contract

This prototypes **reading (a)**: the input stays TLA+ (`SPEC.tla` + `.cfg`,
unchanged), and the checker becomes Spin. Reading (b) — replacing the
input language with Promela — is a different product; the handoff's
`scripts/adapters/spin` plus `test/spin-corpus` already sketch that
shape, and its consequences are listed at the end.

## How it works

`translate.ts` reads the corpus `.tla`/`.cfg` with the Version 2 fragment
parser and emits a Promela model:

- `Init` becomes variable initializers.
- Each named action of `Next` becomes one nondeterministic `do` option,
  wrapped in `atomic { }`, with its guard as the option condition.
- Every assigned variable is snapshotted (`old_x`) first, because TLA+
  reads unprimed names as the pre-step state and primed ones as the
  successor, while sequential Promela reads one current value.
- Each `INVARIANT` becomes a `#define` plus an `ltl { [] Inv }` claim.
- A `:: break` option models TLA+ stuttering.

Run it (from `pstack/skills/statechart`):

```sh
node --disable-warning=ExperimentalWarning \
  prototypes/v4-spin/translate.ts scripts/test/corpus/DieHard \
  --out prototypes/v4-spin/diehard.pml

# Spin side (Docker toolchain image, see toolchain/Dockerfile):
docker run --rm -v <dir>:/work -w /work statechart-spin:prototype sh -c \
  'spin -a model.pml && gcc -O1 -o pan pan.c && ./pan -N TypeOK_safety && ./pan -N NotSolved_safety'
```

## Measured result on DieHard (2026-12-03)

TLC ground truth from the committed golden output: 16 states; `TypeOK`
holds; `NotSolved` breaks with a **6-step** shortest path ending at
`big=4, small=3` (the puzzle solution).

| Check | TLC (golden) | Spin (translated) | Agreement |
| --- | --- | --- | --- |
| `TypeOK` safety | holds | `errors: 0` | ✔ |
| `NotSolved` safety | breaks | `errors: 1` | ✔ |
| Counterexample end state | `big=4 small=3` | trail replay ends `big = 4, small = 3` | ✔ |
| Counterexample length | 6 steps (shortest) | 56 steps (DFS) | ✘ not shortest |
| Distinct states | 16 | 714 naive / 336 with `atomic` / 144 with `hidden` snapshots | ✘ granularity differs |
| Trail replay | n/a (TLC prints the path) | `spin -t -p -g` replays with values | ✔ |

All six handoff `spin-corpus` known-bug cases also reproduce their
expected statuses under this toolchain (cache-db-race and
sync-deadlock find their counterexamples with replayable trails;
cache-db-serialized and mutual-exclusion verify; mutex-ltl needs its
per-claim protocol — `pan -a -N EventuallyBothCritical` finds the
liveness counterexample, the safety claim passes).

## Measured translation losses

1. **Successor-state vs sequential assignment.** `small' = small - (big' - big)`
   mistranslates to `small = small - (big - big)` (= 0) without old-value
   snapshots: the naive emission produced a wrong model, caught by
   comparing against TLC's counterexample. The translator now snapshots
   every assigned variable and *refuses* (with a named error) actions that
   read a primed variable assigned by a *later* conjunct, which would need
   explicit successor-state construction.
2. **No conditional expression in Promela.** `Min(m,n) == IF m < n THEN m ELSE n`
   inlines into `if :: cond -> x = a :: else -> x = b fi` at the assignment
   level; an IF inside a guard or LTL formula is refused.
3. **Atomicity.** Without `atomic { }`, Spin stores an intermediate state
   per statement: 714 stored states vs TLC's 16. With `atomic`, 336. With
   `hidden` globals for the snapshots, 144. The residual inflation is the
   never-claim product and the stutter/termination option — Spin's state
   count is *claim-product*, TLC's is *variable-assignment*, and they will
   never match numerically.
4. **Not-shortest counterexamples.** Spin's DFS trail for `NotSolved` is
   56 steps against TLC's shortest 6. The original report's "shortest bug
   path" would require a BFS run plus trail post-processing (or accepting
   a longer witness).
5. **No state dump.** TLC's chart is built from `-dump dot,actionlabels`
   (every reachable state's variable bindings). `pan -d` prints the
   transition FSM with process-state numbers but **no per-state variable
   values**, so the original explored-graph chart cannot be rebuilt from
   Spin evidence without new machinery (instrumented re-simulation or
   embedded-C state hooks). Bug-path charts from trails are possible:
   the trail carries values and is replayable.

## What reading (b) would change

Replacing the input language with Promela (the handoff's
`verify --engine spin` path): the product becomes "check a Promela model
with Spin, replay trails" — a coherent tool (the spin-corpus run above is
that product, and its protocol works), but the statechart skill's input
contract, corpus, views, and TLC-shaped chart/report all stop applying.
The operator's model becomes the Promela file; the fidelity question
disappears because nothing is translated — and so does the TLA+ corpus
compatibility the original product is built on.
