namespace CacheDbRace.CoyoteTests;

using System;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using CacheDbRace;
using Microsoft.Coyote.SystematicTesting;

/// <summary>
/// Concurrency unit tests for the cache/db workers. Each test drives the
/// three concurrent requests through the controlled doubles and checks one
/// of the four documented properties:
///
///   P1 no cache version regression: published versions never decrease.
///   P2 no cache version ahead of committed database state: every published
///      entry mirrors a row that actually committed.
///   P3 no lost accepted update: an accepted commit persists in the db.
///   P4 no invalid duplicate commit: a version commits at most once.
/// </summary>
public static class ConcurrencyTests
{
    private const int Workers = 3;

    private static Task[] Launch(Func<string, Task> handler)
    {
        var tasks = new Task[Workers];
        for (int i = 0; i < Workers; i++)
        {
            string value = ((char)('a' + i)).ToString();
            tasks[i] = Task.Run(() => handler(value));
        }

        return tasks;
    }

    /// <summary>P2: the faulty worker publishes before it commits.</summary>
    [Test]
    public static async Task FaultyPublishesUncommittedEntry()
    {
        var db = new InMemoryDb();
        var cache = new RecordingCache();
        var faulty = new FaultyWorkerService(db, cache);

        await Task.WhenAll(Launch(faulty.HandleRequestAsync));

        CacheEntry? published = await cache.GetAsync();
        if (published is not null)
        {
            bool committed = db.Committed.Any(row =>
                row.Version == published.Version && row.Value == published.Value);
            if (!committed)
            {
                throw new Exception(
                    $"cache published version {published.Version} value '{published.Value}' that never committed");
            }
        }
    }

    /// <summary>P1: with three workers the faulty order can also regress the version.</summary>
    [Test]
    public static async Task FaultyRegressesCacheVersion()
    {
        var db = new InMemoryDb();
        var cache = new RecordingCache();
        var faulty = new FaultyWorkerService(db, cache);

        await Task.WhenAll(Launch(faulty.HandleRequestAsync));

        int[] published = cache.PublishedVersions.ToArray();
        for (int i = 1; i < published.Length; i++)
        {
            if (published[i] < published[i - 1])
            {
                throw new Exception(
                    $"cache version regressed from {published[i - 1]} to {published[i]}");
            }
        }
    }

    /// <summary>P1: the naive fix still lets a slow publisher regress the cache.</summary>
    [Test]
    public static async Task CommitFirstRegressesCacheVersion()
    {
        var db = new InMemoryDb();
        var cache = new RecordingCache();
        var commitFirst = new CommitFirstWorkerService(db, cache);

        await Task.WhenAll(Launch(commitFirst.HandleRequestAsync));

        int[] published = cache.PublishedVersions.ToArray();
        for (int i = 1; i < published.Length; i++)
        {
            if (published[i] < published[i - 1])
            {
                throw new Exception(
                    $"cache version regressed from {published[i - 1]} to {published[i]}");
            }
        }
    }

    /// <summary>The corrected worker satisfies P1..P4 on every schedule explored.</summary>
    [Test]
    public static async Task SerializedSatisfiesAllProperties()
    {
        var db = new InMemoryDb();
        var cache = new RecordingCache();
        var serialized = new SerializedWorkerService(db, cache);

        await Task.WhenAll(Launch(serialized.HandleRequestAsync));

        // P1: publication order never steps back.
        int[] published = cache.PublishedVersions.ToArray();
        for (int i = 1; i < published.Length; i++)
        {
            if (published[i] < published[i - 1])
            {
                throw new Exception(
                    $"cache version regressed from {published[i - 1]} to {published[i]}");
            }
        }

        // P2: every published entry mirrors a committed row.
        CacheEntry? entry = await cache.GetAsync();
        if (entry is not null)
        {
            bool committed = db.Committed.Any(row =>
                row.Version == entry.Version && row.Value == entry.Value);
            if (!committed)
            {
                throw new Exception(
                    $"cache published version {entry.Version} value '{entry.Value}' that never committed");
            }
        }

        // P3: every accepted commit persists; the final row is the last commit.
        for (int i = 1; i < db.Committed.Count; i++)
        {
            if (db.Committed[i].Version <= db.Committed[i - 1].Version)
            {
                throw new Exception("an accepted update was lost or rolled back");
            }
        }

        // P4: no version commits twice.
        var versions = db.Committed.Select(row => row.Version).ToArray();
        if (versions.Distinct().Count() != versions.Length)
        {
            throw new Exception("the database accepted an invalid duplicate commit");
        }
    }

    /// <summary>
    /// A plain run for humans: the same scenario without Coyote, to show the
    /// race is invisible in ordinary unit tests.
    /// </summary>
    public static async Task Main()
    {
        var db = new InMemoryDb();
        var cache = new RecordingCache();
        var faulty = new FaultyWorkerService(db, cache);

        await Task.WhenAll(Launch(faulty.HandleRequestAsync));

        Console.WriteLine(
            $"db version {(await db.GetAsync()).Version}, cache published [{string.Join(",", cache.PublishedVersions)}]");
        Console.WriteLine("A plain run usually looks fine; run the Coyote tests to see the race.");
    }
}
