// Version 3 prototype, product 1: the Coyote testability advisor.
//
// Roslyn syntax-only analysis of C# files for concurrency seams, with a
// documented classification. Syntax-only (no MSBuild, no compilation) on
// purpose: the advisor must run over any repository without building it,
// which is the whole point of the "can I test this?" question.
//
// Usage:
//   dotnet run --project advisor -- <paths...> [--out report.json]
//
// Classification rules (also the hand-labeling guide):
//   coyote-ready       the type is async/await driven; no raw threads, no
//                      locks, no timers. Coyote's rewrite controls it.
//   needs-seam         the type mixes async with lock/Monitor, does
//                      blocking I/O (File/Stream/Process), or exposes sync
//                      entry points: testable only behind controlled
//                      doubles or after refactoring.
//   not-testable-as-is raw Thread creation, System.Threading.Timer, or
//                      P/Invoke: Coyote cannot control these today.

using System.Text.Json;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;

var files = new List<string>();
string? outPath = null;
for (int i = 0; i < args.Length; i++)
{
    if (args[i] == "--out") outPath = args[++i];
    else if (File.Exists(args[i])) files.Add(args[i]);
    else if (Directory.Exists(args[i]))
        files.AddRange(Directory.EnumerateFiles(args[i], "*.cs", SearchOption.AllDirectories));
    else Console.Error.WriteLine($"not a path: {args[i]}");
}

var reports = new List<TypeReport>();
foreach (var file in files)
{
    var text = File.ReadAllText(file);
    var tree = CSharpSyntaxTree.ParseText(text, path: file);
    var root = tree.GetCompilationUnitRoot();
    foreach (var type in root.DescendantNodes().OfType<TypeDeclarationSyntax>())
    {
        var seams = new List<Seam>();
        bool rawThread = false, timer = false, pinvoke = false, hasLock = false,
             hasMonitor = false, hasBlockingIo = false, hasAsync = false,
             hasTaskRun = false, hasSyncEntry = false, hasChannel = false,
             hasInterlocked = false;
        foreach (var method in type.Members.OfType<MethodDeclarationSyntax>())
        {
            bool isAsync = method.Modifiers.Any(m => m.Text == "async");
            bool isPublic = method.Modifiers.Any(m => m.Text == "public");
            if (isAsync) hasAsync = true;
            if (isPublic && !isAsync && method.ParameterList.Parameters.Count <= 3)
                hasSyncEntry = true;
            foreach (var inv in method.DescendantNodes().OfType<InvocationExpressionSyntax>())
            {
                var name = inv.Expression.ToString();
                if (name.Contains("Task.Run") || name.Contains("Task.Factory.StartNew")) hasTaskRun = true;
                if (name.Contains("Monitor.") || name.Contains("Mutex")) hasMonitor = true;
                if (name.Contains("File.") || name.Contains("new StreamReader") ||
                    name.Contains("new StreamWriter") || name.Contains("Process.")) hasBlockingIo = true;
                if (name.Contains("Interlocked.")) hasInterlocked = true;
                if (name.Contains("Channel") || name.Contains("ChannelReader") || name.Contains("ChannelWriter")) hasChannel = true;
                if (name.Contains("Thread.Sleep") && !isAsync)
                    seams.Add(new(file, GetLine(method), type.Identifier.Text, method.Identifier.Text,
                        "blocking-wait", "Thread.Sleep in a sync method"));
            }
            foreach (var obj in method.DescendantNodes().OfType<ObjectCreationExpressionSyntax>())
            {
                var t = obj.Type.ToString();
                if (t == "Thread" || t.StartsWith("Thread(")) rawThread = true;
                if (t.Contains("Timer") && t.Contains("Threading") || t == "System.Threading.Timer") timer = true;
                if (t.Contains("Mutex")) hasMonitor = true;
            }
            if (isAsync)
                seams.Add(new(file, GetLine(method), type.Identifier.Text, method.Identifier.Text,
                    "async-method", "async entry point Coyote can schedule"));
        }
        foreach (var locker in type.DescendantNodes().OfType<LockStatementSyntax>())
        {
            hasLock = true;
            seams.Add(new(file, locker.GetLocation().GetLineSpan().StartLinePosition.Line + 1,
                type.Identifier.Text, "", "lock-statement", "lock block invisible to Coyote's scheduler"));
        }
        foreach (var decl in type.DescendantNodes().OfType<MethodDeclarationSyntax>())
            foreach (var attr in decl.AttributeLists.SelectMany(a => a.Attributes))
                if (attr.Name.ToString().Contains("DllImport")) pinvoke = true;
        foreach (var field in type.Members.OfType<FieldDeclarationSyntax>())
            foreach (var v in field.Declaration.Variables)
                if (field.Modifiers.Any(m => m.Text == "volatile"))
                    seams.Add(new(file, GetLine(field), type.Identifier.Text, v.Identifier.Text,
                        "volatile-field", "memory ordering is out of Coyote's scope"));

        string classification;
        string reason;
        if (rawThread) { classification = "not-testable-as-is"; reason = "creates raw Thread objects"; }
        else if (timer) { classification = "not-testable-as-is"; reason = "uses System.Threading.Timer"; }
        else if (pinvoke) { classification = "not-testable-as-is"; reason = "P/Invoke"; }
        else if (hasLock || hasMonitor)
        { classification = "needs-seam"; reason = hasLock ? "contains lock statements" : "uses Monitor/Mutex"; }
        else if (!hasAsync) { classification = "needs-seam"; reason = "no async entry points to control"; }
        else if (hasBlockingIo) { classification = "needs-seam"; reason = "blocking file/process I/O"; }
        else if (hasSyncEntry) { classification = "needs-seam"; reason = "public sync methods alongside async ones"; }
        else { classification = "coyote-ready"; reason = "async/await" + (hasTaskRun ? " + Task.Run (rewritten)" : ""); }

        reports.Add(new TypeReport(file, type.Identifier.Text, classification, reason, seams));
    }
}

var summary = reports
    .GroupBy(r => r.Classification)
    .Select(g => $"{g.Key}: {g.Count()}")
    .ToList();
var json = JsonSerializer.Serialize(new { summary, reports },
    new JsonSerializerOptions { WriteIndented = true });
if (outPath is not null) File.WriteAllText(outPath, json);
else Console.WriteLine(json);
foreach (var line in summary) Console.Error.WriteLine(line);

static int GetLine(SyntaxNode node) =>
    node.GetLocation().GetLineSpan().StartLinePosition.Line + 1;

record Seam(string File, int Line, string Type, string Member, string Kind, string Evidence);
record TypeReport(
    string File,
    string Type,
    string Classification,
    string Reason,
    List<Seam> Seams);
