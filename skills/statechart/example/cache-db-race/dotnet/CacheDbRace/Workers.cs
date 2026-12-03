namespace CacheDbRace;

/// <summary>
/// The faulty worker: it publishes the cache entry BEFORE committing the row,
/// so a losing request leaves the cache claiming a version whose write never
/// committed. This mirrors cache-db-race.pml.
/// </summary>
public sealed class FaultyWorkerService
{
    private readonly IDbRepository db;
    private readonly ICache cache;

    public FaultyWorkerService(IDbRepository db, ICache cache)
    {
        this.db = db;
        this.cache = cache;
    }

    public async Task HandleRequestAsync(string value)
    {
        DbRow row = await this.db.GetAsync();
        var candidate = new DbRow(row.Version + 1, value);
        await this.cache.SetAsync(new CacheEntry(candidate.Version, candidate.Value));
        await this.db.UpdateAsync(candidate);
    }
}

/// <summary>
/// The naive fix: it commits the row first and publishes only after its own
/// commit succeeds, invalidating the cache on a rejected write. No
/// uncommitted entry can reach the cache any more, but a slow publisher can
/// still overwrite a younger worker's entry with its older one, so the
/// published versions can regress. This mirrors cache-db-commit-first.pml.
/// </summary>
public sealed class CommitFirstWorkerService
{
    private readonly IDbRepository db;
    private readonly ICache cache;

    public CommitFirstWorkerService(IDbRepository db, ICache cache)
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
/// The corrected worker: the whole update path -- read the row, commit it,
/// then publish or invalidate -- runs under one exclusive section, so no
/// second worker can interleave between a worker's commit and its
/// publication. This mirrors cache-db-serialized.pml.
/// </summary>
public sealed class SerializedWorkerService
{
    private readonly IDbRepository db;
    private readonly ICache cache;
    private readonly SemaphoreSlim updateLock = new(1, 1);

    public SerializedWorkerService(IDbRepository db, ICache cache)
    {
        this.db = db;
        this.cache = cache;
    }

    public async Task HandleRequestAsync(string value)
    {
        await this.updateLock.WaitAsync();
        try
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
        finally
        {
            this.updateLock.Release();
        }
    }
}
