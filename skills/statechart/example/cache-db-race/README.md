# Cache/database race: the end-to-end example

Two .NET workers serve concurrent writes through one versioned database row
and one cache entry. A request reads the row, computes the next version,
commits under optimistic concurrency, and publishes the cache entry. The
faulty order publishes before it commits, so the cache can show a version
whose write never committed, or a version older than the one published before
it.

The same protocol exists twice: once in C# that a real service could compile,
and once as an abstract Promela model. Coyote tests the implementation; Spin
checks the model exhaustively. Neither result proves the other: Spin proves
the abstraction as written, Coyote tests the implementation within its
iteration budget against controlled doubles.

## The four properties

Both sides check the same four documented properties:

| Id | Property |
| --- | --- |
| P1 | No cache version regression: published cache versions never decrease. |
| P2 | No cache version ahead of committed database state: every published entry mirrors a row that actually committed. |
| P3 | No lost accepted update: an accepted commit persists in the database. |
| P4 | No invalid duplicate commit: a version commits at most once. |

## The mapping

The model's actors and the implementation's methods correspond one to one.
When the code changes, keep this table true or the two verdicts stop being
about the same protocol:

```text
Promela actor/action       C# implementation
-------------------------------------------------
worker-a / worker-b        Concurrent request/task
read_database              Repository.GetAsync
commit_database            Repository.UpdateAsync
publish_cache              Cache.SetAsync
invalidate_cache           Cache.InvalidateAsync
db_version                 Database row version
cache_version              Cached entry version
```

## Three variants, one race

| Variant | Coyote | Spin |
| --- | --- | --- |
| Faulty (publish, then commit) | P2 violated: an uncommitted entry reaches the cache; P1 can also regress. | P2 violated. |
| Commit-first (commit, then publish) | P1 violated: a slow publisher overwrites a younger worker's entry. | P1 violated. |
| Serialized (the whole update path under one exclusive section) | verified within the iteration budget. | verified exhaustively. |

The middle row is the lesson of the example: the obvious fix repairs the
property that failed, and both engines then find the subtler race that the
obvious fix leaves open.

## Run it

From the skill's scripts folder, with the engine profiles installed
(`statechart doctor` reports what is missing):

```sh
# The implementation, systematically tested:
node --disable-warning=ExperimentalWarning statechart.ts verify \
  --engine coyote \
  --project ../example/cache-db-race/dotnet/CacheDbRace.CoyoteTests/CacheDbRace.CoyoteTests.csproj \
  --test FaultyPublishesUncommittedEntry --iterations 200 --out coyote-out

# The abstract protocol, exhaustively checked:
node --disable-warning=ExperimentalWarning statechart.ts verify \
  --engine spin \
  --model ../example/cache-db-race/promela/cache-db-race.pml \
  --out spin-out

# Both engines, independently, with a combined report:
node --disable-warning=ExperimentalWarning statechart.ts verify \
  --engine both \
  --project ../example/cache-db-race/dotnet/CacheDbRace.CoyoteTests/CacheDbRace.CoyoteTests.csproj \
  --test FaultyPublishesUncommittedEntry \
  --model ../example/cache-db-race/promela/cache-db-race.pml \
  --iterations 200 --out both-out
```

`--out` must name a new or empty folder. Exit codes: 0 verified, 1
counterexample found, 2 configuration or tool error, 3 inconclusive.

To see that the race is invisible to a plain test, run the test project's
`Main` once with `dotnet run`: the ordinary interleaving almost always looks
fine; the failing schedules only appear under Coyote's controlled scheduler.

## What the doubles abstract away

The database double enforces the same optimistic-concurrency rule a real
conditional update does, and the cache double records every publication.
What they cannot model:

- The real database's transaction isolation level, lock waits, and failover
  behavior. A clean Coyote run proves the code drives the seams correctly; it
  does not prove the seams are what the production database does.
- The real cache's eviction, TTL, and network partition behavior. Invalidation
  succeeding in the double says nothing about a cache node that was down.
- Serialization or memory-ordering effects on the CLR; Coyote explores
  sequentially consistent schedules only.

Those gaps need integration tests against the real stores, or a model that
adds their failure modes to the abstraction.

## Reading a failure

Each run writes `report.md`, `result.json` (the normalized evidence), the raw
engine artifacts, and Mermaid charts. A failing run preserves the
counterexample: Spin's trail under `spin/counterexample.trail` and Coyote's
schedule under `coyote/trace.json`, each replayable with `statechart replay`.
Replay the counterexample against the real code, one step per action, before
changing anything: if the failure does not occur in the real system, the model
or the double is wrong, not the code.
