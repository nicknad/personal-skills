namespace CacheDbRace;

/// <summary>A row of the single database record this example models.</summary>
/// <param name="Version">The row's optimistic-concurrency version.</param>
/// <param name="Value">The row's payload.</param>
public record DbRow(int Version, string Value);

/// <summary>A cache entry carrying the version of the row it mirrors.</summary>
public record CacheEntry(int Version, string Value);

/// <summary>
/// The database seam. A real repository talks to a database; the Coyote tests
/// substitute an in-memory double whose seams yield, so the scheduler can
/// interleave workers between a read and a write.
/// </summary>
public interface IDbRepository
{
    Task<DbRow> GetAsync();

    /// <summary>
    /// Commits under optimistic concurrency: the row only moves forward when
    /// the caller read the current version. Returns false when the version
    /// went stale, exactly like a real conditional update.
    /// </summary>
    Task<bool> UpdateAsync(DbRow row);
}

/// <summary>The cache seam: one entry, set or invalidated.</summary>
public interface ICache
{
    Task<CacheEntry?> GetAsync();

    Task SetAsync(CacheEntry entry);

    Task InvalidateAsync();
}
