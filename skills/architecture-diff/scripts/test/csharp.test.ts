import assert from "node:assert/strict";
import { test } from "node:test";
import type { Resolution } from "../extract.ts";
import { csharpAdapter, parseCsharpFile } from "../languages/csharp.ts";

const analyzerOf = (files: Record<string, string>, manifests: Record<string, string> = {}) => {
  const filesMap = new Map(Object.entries(files));
  const manifestMap = new Map(Object.entries(manifests));
  return csharpAdapter.createAnalyzer({
    files: filesMap,
    paths: new Set([...filesMap.keys(), ...manifestMap.keys()]),
    manifests: manifestMap,
  });
};

const targetsOf = (resolution: Resolution, expected?: string[]): string[] => {
  assert.equal(resolution.status, "resolved", JSON.stringify(resolution));
  return resolution.status === "resolved" ? resolution.targets : [];
};

const pickImports = (imports: ReturnType<ReturnType<typeof analyzerOf>["extract"]>) =>
  imports.map(({ specifier, line, mode }) => ({ specifier, line, mode }));

test("extracts C# using directives and ignores resources, strings, raw strings, and preprocessor lines", () => {
  const code = [
    "using System;",
    "global using Acme.Billing;",
    "using static Acme.Util.Strings;",
    "using P = Acme.Models.Person;",
    "using B = Acme.Billing;",
    "using (var stream = Open()) { }",
    "void M() { using var resource = Open(); }",
    "// using Fake.Comment;",
    "/* using Fake.Block; */",
    'var s = "using Fake.String;";',
    'var v = @"using Fake.Verbose;";',
    'var r = """using Fake.Raw;""";',
    'var i = $"using {nameof(Thing)}";',
    "#region using Fake.Region;",
    "#endregion",
    "namespace Acme.App;",
    "class Controller {}",
  ].join("\n");
  const analyzer = analyzerOf({ "src/Controller.cs": code });
  assert.deepEqual(pickImports(analyzer.extract("src/Controller.cs", code)), [
    { specifier: "System", line: 1, mode: "namespace" },
    { specifier: "Acme.Billing", line: 2, mode: "namespace" },
    { specifier: "Acme.Util.Strings", line: 3, mode: "type" },
    { specifier: "Acme.Models.Person", line: 4, mode: "alias" },
    { specifier: "Acme.Billing", line: 5, mode: "alias" },
  ]);
  const parsed = parseCsharpFile(code);
  assert.deepEqual(parsed.types, [{ fullName: "Acme.App.Controller", namespaceName: "Acme.App" }]);
});

test("resolves namespace, static type, alias, and nested type using directives", () => {
  const files = {
    "src/Billing/Invoice.cs": [
      "namespace Acme.Billing;",
      "",
      "public class Invoice {}",
      "public record Customer(string Name);",
    ].join("\n"),
    "src/Billing/Partial.cs": [
      "namespace Acme.Billing {",
      "  public static class Helpers {}",
      "}",
    ].join("\n"),
    "src/Core/Nested.cs": [
      "namespace Acme {",
      "  namespace Core {",
      "    public class Outer {",
      "      public class Inner {}",
      "    }",
      "  }",
      "}",
    ].join("\n"),
    "src/Billing/GlobalUsings.cs": "global using Acme.Billing;\n",
    "src/App/Program.cs": [
      "using Acme.Billing;",
      "using static Acme.Billing.Helpers;",
      "using Inv = Acme.Billing.Invoice;",
      "using B = Acme.Billing;",
      "using Nested = Acme.Core.Outer.Inner;",
      "using System.Text;",
      "using Missing.Namespace;",
      "namespace Acme.App {",
      "  using Acme.Billing;",
      "  class Program {}",
      "}",
    ].join("\n"),
  };
  const analyzer = analyzerOf(files);
  const program = analyzer.extract("src/App/Program.cs", files["src/App/Program.cs"]);
  const resolved = program.map((raw) => analyzer.resolve("src/App/Program.cs", raw));

  assert.deepEqual(targetsOf(resolved[0]), ["src/Billing/Invoice.cs", "src/Billing/Partial.cs"]);
  assert.deepEqual(targetsOf(resolved[1]), ["src/Billing/Partial.cs"]);
  assert.deepEqual(targetsOf(resolved[2]), ["src/Billing/Invoice.cs"]);
  assert.deepEqual(targetsOf(resolved[3]), ["src/Billing/Invoice.cs", "src/Billing/Partial.cs"]);
  assert.deepEqual(targetsOf(resolved[4]), ["src/Core/Nested.cs"]);
  assert.equal(resolved[5].status, "external");
  assert.equal(resolved[6].status, "external");
  assert.deepEqual(targetsOf(resolved[7]), ["src/Billing/Invoice.cs", "src/Billing/Partial.cs"]);
  assert.deepEqual(
    analyzer.resolve("src/App/Program.cs", { specifier: "Acme", line: 1, mode: "namespace" }),
    { status: "external" },
  );

  const global = analyzer.extract("src/Billing/GlobalUsings.cs", files["src/Billing/GlobalUsings.cs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("src/Billing/GlobalUsings.cs", global[0])), [
    "src/Billing/Invoice.cs",
    "src/Billing/Partial.cs",
  ]);
});

test("emits project edges from csproj ProjectReference items and ignores comments and MSBuild properties", () => {
  const manifests = {
    "src/App/App.csproj": [
      '<Project Sdk="Microsoft.NET.Sdk">',
      "  <ItemGroup>",
      '    <!-- <ProjectReference Include="..\\Deleted\\Deleted.csproj" /> -->',
      '    <ProjectReference Include="..\\Core\\Core.csproj" />',
      '    <ProjectReference Include="../Util/Util.csproj"></ProjectReference>',
      '    <ProjectReference Include="$(Generated)Missing.csproj" />',
      "  </ItemGroup>",
      "</Project>",
    ].join("\n"),
    "src/Core/Core.csproj": '<Project Sdk="Microsoft.NET.Sdk" />\n',
    "src/Util/Util.csproj": '<Project Sdk="Microsoft.NET.Sdk" />\n',
  };
  const files = {
    "src/App/Program.cs": "namespace App; class Program {}\n",
    "src/Core/Core.cs": "namespace Core; class Logic {}\n",
    "src/Util/Util.cs": "namespace Util; class Helpers {}\n",
  };
  const analyzer = analyzerOf(files, manifests);
  assert.deepEqual(analyzer.manifestEdges?.(), [
    {
      file: "src/App/App.csproj",
      line: 4,
      specifier: "..\\Core\\Core.csproj",
      targetFile: "src/Core/Core.csproj",
      kind: "project",
    },
    {
      file: "src/App/App.csproj",
      line: 5,
      specifier: "../Util/Util.csproj",
      targetFile: "src/Util/Util.csproj",
      kind: "project",
    },
  ]);
});

test("resolves using directives relative to the enclosing namespace", () => {
  const files = {
    "src/FluentValidation/Internal/Extensions.cs":
      "namespace FluentValidation.Internal;\npublic class Extensions {}\n",
    "src/FluentValidation/Validators/Validator.cs":
      "namespace FluentValidation.Validators;\npublic class Validator {}\n",
    "src/FluentValidation.Tests/FileScoped.cs":
      "namespace FluentValidation.Tests;\nusing Internal;\nclass FileScoped {}\n",
    "src/FluentValidation.Tests/Block.cs":
      "namespace FluentValidation.Tests {\n  using Validators;\n  class Block {}\n}\n",
  };
  const analyzer = analyzerOf(files);
  const fileScoped = analyzer.extract("src/FluentValidation.Tests/FileScoped.cs", files["src/FluentValidation.Tests/FileScoped.cs"]);
  assert.deepEqual(fileScoped[0].scope, ["FluentValidation", "Tests"]);
  assert.deepEqual(targetsOf(analyzer.resolve("src/FluentValidation.Tests/FileScoped.cs", fileScoped[0])), [
    "src/FluentValidation/Internal/Extensions.cs",
  ]);
  const block = analyzer.extract("src/FluentValidation.Tests/Block.cs", files["src/FluentValidation.Tests/Block.cs"]);
  assert.deepEqual(targetsOf(analyzer.resolve("src/FluentValidation.Tests/Block.cs", block[0])), [
    "src/FluentValidation/Validators/Validator.cs",
  ]);
});

test("ignores namespaces, types, and usings inside strings and comments", () => {
  const code = [
    "var raw = \"\"\"",
    "namespace Fake;",
    "class Ghost {}",
    "using Fake.Strings;",
    "\"\"\";",
    'var s = "class Ghost2 { }";',
    "/* namespace FakeBlock { class Hidden {} } */",
  ].join("\n");
  const parsed = parseCsharpFile(code);
  assert.deepEqual(parsed.imports, []);
  assert.deepEqual(parsed.types, []);
});
