/* cache-db-race.pml -- a deliberately faulty model.
 *
 * Abstract protocol of two .NET workers serving concurrent writes through a
 * versioned database row and a cache entry. The faulty order publishes the
 * cache entry BEFORE committing the database row, so an interleaving exists
 * where the cache shows a version+value that never committed.
 *
 * Properties (assertions):
 *   P1 no cache version regression: published cache versions never decrease.
 *   P2 no cache version ahead of committed database state: a cache entry may
 *      only name a version+value that actually committed.
 *   P3 no lost accepted update: a committed version is never rolled back.
 *   P4 no invalid duplicate commit: a version commits at most once.
 *
 * Mapping to the C# example (example/cache-db-race):
 *   Promela actor/action       C# implementation
 *   ---------------------------------------------------------------
 *   worker-a / worker-b        Concurrent request/task
 *   read_database              Repository.GetAsync
 *   commit_database            Repository.UpdateAsync
 *   publish_cache              Cache.SetAsync
 *   invalidate_cache           Cache.InvalidateAsync
 *   db_version                 Database row version
 *   cache_version              Cached entry version
 */

int db_version = 0;          /* Database row version */
int db_value = 0;             /* Value of the last committed row: 1=a, 2=b */
int committed_v1 = 0;         /* P4: commits of version 1 */
int committed_value_v1 = 0;   /* Value that committed as version 1 */

int cache_version = 0;        /* 0 means no cache entry */
int cache_value = 0;
int last_published = 0;       /* P1: highest version ever published */

inline publish(candidate_version, value)
{
  /* P1: a publish below an earlier publish is a regression. */
  assert(candidate_version >= last_published);
  /* P2: the cache may only hold a version+value that committed. */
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

inline commit(candidate_version, value, read_version)
{
  if
  :: db_version == read_version ->
    /* P3 and P4: the row only moves forward and a version commits once. */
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

/* The faulty worker publishes the cache entry before committing the row. */
active proctype WorkerA()
{
  int read_version;
  printf("@SC_EVENT|worker-a|read_database|db_version=%d\n", db_version);
  read_version = db_version;
  publish(read_version + 1, 1);
  commit(read_version + 1, 1, read_version);
  printf("@SC_EVENT|worker-a|done|db_version=%d,cache_version=%d\n", db_version, cache_version)
}

active proctype WorkerB()
{
  int read_version;
  printf("@SC_EVENT|worker-b|read_database|db_version=%d\n", db_version);
  read_version = db_version;
  publish(read_version + 1, 2);
  commit(read_version + 1, 2, read_version);
  printf("@SC_EVENT|worker-b|done|db_version=%d,cache_version=%d\n", db_version, cache_version)
}
