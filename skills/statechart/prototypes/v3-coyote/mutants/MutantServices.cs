namespace CacheDbRace.Mutants;

using CacheDbRace;

/// <summary>
/// Injected concurrency bugs for the mutation measurement. Each mutant is a
/// small, realistic change to a correct worker; the generated tests either
/// catch it under Coyote's scheduler (killed) or the mutant survives.
/// </summary>

/// <summary>
/// Mutant M1: ignores the conditional-update result. The worker commits
/// first but publishes unconditionally, so a worker whose commit was
/// rejected still publishes its entry: P2 violated (cache ahead of the
/// committed database state). Bug class: ignoring an optimistic-concurrency
/// rejection.
/// </summary>
public sealed class IgnoreRejectService
{
    private readonly IDbRepository db;
    private readonly ICache cache;

    public IgnoreRejectService(IDbRepository db, ICache cache)
    {
        this.db = db;
        this.cache = cache;
    }

    public async Task HandleRequestAsync(string value)
    {
        DbRow row = await this.db.GetAsync();
        var candidate = new DbRow(row.Version + 1, value);
        await this.db.UpdateAsync(candidate);
        await this.cache.SetAsync(new CacheEntry(candidate.Version, candidate.Value));
    }
}

/// <summary>
/// Mutant M2: the serialized worker without the exclusive section. The
/// mutation deletes the SemaphoreSlim guard, so a slow publisher can
/// overwrite a younger worker's entry: P1 violated (cache version
/// regression). Bug class: dropping the critical section.
/// </summary>
public sealed class NoLockWorkerService
{
    private readonly IDbRepository db;
    private readonly ICache cache;

    public NoLockWorkerService(IDbRepository db, ICache cache)
    {
        this.db = db;
        this.cache = cache;
    }

    public async Task HandleRequestAsync(string value)
    {
        DbRow row = await this.db.GetAsync();
        var candidate = new DbRow(row.Version + 1, value);
        bool committed = await this.db.UpdateAsync(candidate);
        if (committed)
        {
            await this.cache.SetAsync(new CacheEntry(candidate.Version, candidate.Value));
        }
        else
        {
            await this.cache.InvalidateAsync();
        }
    }
}

/// <summary>
/// Mutant M3: publishes the version it READ instead of the version it
/// commits. A losing worker publishes the current row's version with its
/// own value, so the cache can carry a version whose value never committed:
/// P2 violated, and a later re-read can also regress: P1 at risk. Bug
/// class: stale-value publication.
/// </summary>
public sealed class StalePublishWorkerService
{
    private readonly IDbRepository db;
    private readonly ICache cache;

    public StalePublishWorkerService(IDbRepository db, ICache cache)
    {
        this.db = db;
        this.cache = cache;
    }

    public async Task HandleRequestAsync(string value)
    {
        DbRow row = await this.db.GetAsync();
        var candidate = new DbRow(row.Version + 1, value);
        await this.db.UpdateAsync(candidate);
        await this.cache.SetAsync(new CacheEntry(row.Version, candidate.Value));
    }
}
