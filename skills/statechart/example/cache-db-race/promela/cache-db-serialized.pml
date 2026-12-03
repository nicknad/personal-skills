/* cache-db-serialized.pml -- the corrected model.
 *
 * The whole update path -- read the row, commit it, then publish or
 * invalidate the cache -- runs inside one exclusive section, so no second
 * worker can interleave between a worker's commit and its publication. All
 * four properties hold on every interleaving Spin explores.
 */

int db_version = 0;
int db_value = 0;
int committed_v1 = 0;
int committed_value_v1 = 0;

int cache_version = 0;
int cache_value = 0;
int last_published = 0;

/* The exclusive section is a channel semaphore: preloaded with one token,
 * acquire is a receive that blocks while the token is taken, release is a
 * send. Queue operations are indivisible, so exactly one worker holds the
 * section at a time. */
chan update_lock = [1] of { int };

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

inline serialized_update(value)
{
  int read_version;
  int candidate;
  /* Acquire the exclusive section: blocks while the token is taken. */
  update_lock ? _;
  printf("@SC_EVENT|worker|read_database|db_version=%d\n", db_version);
  read_version = db_version;
  candidate = read_version + 1;
  commit(candidate, value, read_version);
  if
  :: db_version == candidate -> publish(candidate, value)
  :: else -> invalidate()
  fi;
  update_lock ! 0
}

/* Preload the semaphore with its single token. */
active proctype LockInit()
{
  update_lock ! 0
}

active proctype WorkerA()
{
  serialized_update(1);
  printf("@SC_EVENT|worker-a|done|db_version=%d,cache_version=%d\n", db_version, cache_version)
}

active proctype WorkerB()
{
  serialized_update(2);
  printf("@SC_EVENT|worker-b|done|db_version=%d,cache_version=%d\n", db_version, cache_version)
}
