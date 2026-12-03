namespace CacheDbRace;

using System.Collections.Generic;

/// <summary>
/// The controlled database double: optimistic concurrency over one row, plus
/// a commit history the tests read back. Every seam awaits a yield, which is
/// the scheduling point Coyote uses to interleave workers where a real
/// repository would do I/O.
/// </summary>
public sealed class InMemoryDb : IDbRepository
{
    private readonly List<DbRow> rows = new() { new DbRow(0, "init") };

    /// <summary>Every accepted write, in commit order.</summary>
    public readonly List<DbRow> Committed = new();

    public async Task<DbRow> GetAsync()
    {
        await Task.Yield();
        return this.rows[0];
    }

    public async Task<bool> UpdateAsync(DbRow row)
    {
        await Task.Yield();
        if (row.Version == this.rows[0].Version + 1)
        {
            this.rows[0] = row;
            this.Committed.Add(row);
            return true;
        }

        return false;
    }
}

/// <summary>
/// The controlled cache double: one entry plus the publication history the
/// tests read back.
/// </summary>
public sealed class RecordingCache : ICache
{
    private CacheEntry? entry;

    /// <summary>The version of every publication, in publication order.</summary>
    public readonly List<int> PublishedVersions = new();

    public async Task<CacheEntry?> GetAsync()
    {
        await Task.Yield();
        return this.entry;
    }

    public async Task SetAsync(CacheEntry newEntry)
    {
        await Task.Yield();
        this.entry = newEntry;
        this.PublishedVersions.Add(newEntry.Version);
    }

    public async Task InvalidateAsync()
    {
        await Task.Yield();
        this.entry = null;
    }
}
