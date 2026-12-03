/* cache-db-commit-first.pml -- the naive fix, still faulty.
 *
 * Same protocol as cache-db-race.pml, but the worker commits the database row
 * FIRST and publishes the cache entry only after its own commit succeeds. A
 * losing commit invalidates the cache. P2 is now safe, but P1 is not: a worker
 * that commits version 1 can still publish it AFTER another worker published
 * version 2, so the published versions can regress.
 */

int db_version = 0;
int db_value = 0;
int committed_v1 = 0;
int committed_value_v1 = 0;

int cache_version = 0;
int cache_value = 0;
int last_published = 0;

inline publish(candidate_version, value)
{
  assert(candidate_version >= last_published);
  if
  :: candidate_version == 1 ->
    assert(committed_v1 > 0 && committed_value_v1 == value)
  :: else -> skip
  fi;
  cache_version = candidate_version;
  cache_value = value;
  last_published = candidate_version;
  printf("@SC_EVENT|worker|publish_cache|cache_version=%d,cache_value=%d\n", cache_version, cache_value)
}

inline invalidate()
{
  cache_version = 0;
  cache_value = 0;
  printf("@SC_EVENT|worker|invalidate_cache|db_version=%d\n", db_version)
}

inline commit(candidate_version, value, read_version)
{
  if
  :: db_version == read_version ->
    assert(db_version == read_version);
    assert(candidate_version == 1 || committed_v1 <= 1);
    db_version = candidate_version;
    db_value = value;
    if
    :: candidate_version == 1 ->
      committed_v1 = committed_v1 + 1;
      committed_value_v1 = value
    :: else -> skip
    fi;
    printf("@SC_EVENT|worker|commit_database|db_version=%d,db_value=%d\n", db_version, db_value)
  :: else ->
    printf("@SC_EVENT|worker|commit-rejected|candidate=%d\n", candidate_version)
  fi
}

active proctype WorkerA()
{
  int read_version;
  int candidate;
  printf("@SC_EVENT|worker-a|read_database|db_version=%d\n", db_version);
  read_version = db_version;
  candidate = read_version + 1;
  commit(candidate, 1, read_version);
  if
  :: db_version == candidate -> publish(candidate, 1)
  :: else -> invalidate()
  fi;
  printf("@SC_EVENT|worker-a|done|db_version=%d,cache_version=%d\n", db_version, cache_version)
}

active proctype WorkerB()
{
  int read_version;
  int candidate;
  printf("@SC_EVENT|worker-b|read_database|db_version=%d\n", db_version);
  read_version = db_version;
  candidate = read_version + 1;
  commit(candidate, 2, read_version);
  if
  :: db_version == candidate -> publish(candidate, 2)
  :: else -> invalidate()
  fi;
  printf("@SC_EVENT|worker-b|done|db_version=%d,cache_version=%d\n", db_version, cache_version)
}
