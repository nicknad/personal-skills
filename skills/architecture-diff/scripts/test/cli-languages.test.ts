import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.resolve(here, "..", "architecture-diff.ts");

const git = (cwd: string, ...args: string[]): string => {
  const result = spawnSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.trim();
};

const write = (root: string, relative: string, content: string): void => {
  const target = path.join(root, relative);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, content, "utf8");
};

const initRepo = (): { dir: string; commit: (files: Record<string, string>, message: string) => string } => {
  const dir = mkdtempSync(path.join(tmpdir(), "architecture-diff-lang-"));
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test User");
  git(dir, "checkout", "-q", "-b", "main");
  return {
    dir,
    commit(files, message) {
      for (const [relative, content] of Object.entries(files)) write(dir, relative, content);
      git(dir, "add", "-A");
      git(dir, "commit", "-q", "-m", message);
      return git(dir, "rev-parse", "HEAD");
    },
  };
};

const runCli = (args: string[]) =>
  spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", cli, ...args], {
    encoding: "utf8",
  });

const edgeByKind = (result: { edges: Array<{ kind: string }> }, kind: string) => {
  const matches = result.edges.filter((edge) => edge.kind === kind);
  assert.equal(matches.length, 1, `expected one ${kind} edge`);
  return matches[0] as {
    kind: string;
    from: string;
    to: string;
    status: string;
    sites: Array<{ file: string; line: number; specifier: string }>;
  };
};

test("CLI reports Rust module imports and Cargo crate edges", () => {
  const repo = initRepo();
  const outParent = mkdtempSync(path.join(tmpdir(), "architecture-diff-out-"));
  try {
    const base = repo.commit(
      {
        "Cargo.toml": '[workspace]\nmembers = ["crates/core", "crates/app"]\n',
        "crates/core/Cargo.toml": '[package]\nname = "acme-core"\n',
        "crates/core/src/lib.rs": "pub mod model;\n",
        "crates/core/src/model.rs": "pub struct Item;\n",
        "crates/app/Cargo.toml": '[package]\nname = "acme-app"\n\n[dependencies]\n',
        "crates/app/src/main.rs": "mod service;\nuse crate::service::run;\nfn main() { run(); }\n",
        "crates/app/src/service.rs": "pub fn run() {}\n",
      },
      "base",
    );
    const head = repo.commit(
      {
        "crates/app/Cargo.toml":
          '[package]\nname = "acme-app"\n\n[dependencies]\nacme-core = { path = "../core" }\n',
        "crates/app/src/service.rs": "use acme_core::model::Item;\npub fn run() {}\n",
      },
      "head",
    );
    const out = path.join(outParent, "rust");
    const result = runCli([`${base}..${head}`, "--repo", repo.dir, "--out", out]);
    assert.equal(result.status, 0, result.stderr);

    const data = JSON.parse(fs.readFileSync(path.join(out, "result.json"), "utf8"));
    assert.deepEqual(
      data.nodes.map((node: { status: string; id: string }) => `${node.status}:${node.id}`),
      ["modified:crates/app", "unchanged:crates/core"],
    );

    const crate = edgeByKind(data, "crate");
    assert.equal(crate.status, "added");
    assert.equal(crate.from, "crates/app");
    assert.equal(crate.to, "crates/core");
    assert.deepEqual(crate.sites, [
      { file: "crates/app/Cargo.toml", line: 5, specifier: "acme-core" },
    ]);

    const importEdge = edgeByKind(data, "import");
    assert.equal(importEdge.status, "added");
    assert.equal(importEdge.from, "crates/app");
    assert.equal(importEdge.to, "crates/core");
    assert.deepEqual(importEdge.sites, [
      { file: "crates/app/src/service.rs", line: 1, specifier: "acme_core::model::Item" },
    ]);

    const chart = fs.readFileSync(path.join(out, "chart.mmd"), "utf8");
    assert.match(chart, /\[MOD\] crates\/app/);
    assert.match(chart, /\[NEW\] crate/);
    assert.match(chart, /\[NEW\] import/);
    const report = fs.readFileSync(path.join(out, "report.md"), "utf8");
    assert.match(report, /`crates\/app` -> `crates\/core` \(crate\)/);
    assert.match(report, /`crates\/app\/Cargo\.toml:5` `acme-core`/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(outParent, { recursive: true, force: true });
  }
});

test("CLI reports C# namespace usings and csproj project references", () => {
  const repo = initRepo();
  const outParent = mkdtempSync(path.join(tmpdir(), "architecture-diff-out-"));
  try {
    const base = repo.commit(
      {
        "src/App/App.csproj": '<Project Sdk="Microsoft.NET.Sdk">\n  <ItemGroup>\n  </ItemGroup>\n</Project>\n',
        "src/App/Program.cs": "using Acme.Core;\nnamespace App;\nclass Program {}\n",
      },
      "base",
    );
    const head = repo.commit(
      {
        "src/App/App.csproj":
          '<Project Sdk="Microsoft.NET.Sdk">\n  <ItemGroup>\n    <ProjectReference Include="..\\Core\\Core.csproj" />\n  </ItemGroup>\n</Project>\n',
        "src/Core/Core.csproj": '<Project Sdk="Microsoft.NET.Sdk" />\n',
        "src/Core/Logic.cs": "namespace Acme.Core;\npublic class Logic {}\n",
      },
      "head",
    );
    const out = path.join(outParent, "csharp");
    const result = runCli([`${base}..${head}`, "--repo", repo.dir, "--out", out]);
    assert.equal(result.status, 0, result.stderr);

    const data = JSON.parse(fs.readFileSync(path.join(out, "result.json"), "utf8"));
    assert.deepEqual(
      data.nodes.map((node: { status: string; id: string }) => `${node.status}:${node.id}`),
      ["added:src/Core", "unchanged:src/App"],
    );

    const importEdge = edgeByKind(data, "import");
    assert.equal(importEdge.status, "added");
    assert.equal(importEdge.from, "src/App");
    assert.equal(importEdge.to, "src/Core");
    assert.deepEqual(importEdge.sites, [
      { file: "src/App/Program.cs", line: 1, specifier: "Acme.Core" },
    ]);

    const project = edgeByKind(data, "project");
    assert.equal(project.status, "added");
    assert.equal(project.from, "src/App");
    assert.equal(project.to, "src/Core");
    assert.deepEqual(project.sites, [
      { file: "src/App/App.csproj", line: 3, specifier: "..\\Core\\Core.csproj" },
    ]);

    const chart = fs.readFileSync(path.join(out, "chart.mmd"), "utf8");
    assert.match(chart, /\[NEW\] src\/Core/);
    assert.match(chart, /"src\/App"/);
    assert.doesNotMatch(chart, /\[MOD\] src\/App/);
    assert.match(chart, /\[NEW\] project/);
    assert.match(chart, /\[NEW\] import/);
    const report = fs.readFileSync(path.join(out, "report.md"), "utf8");
    assert.match(report, /`src\/App` -> `src\/Core` \(project\)/);
    assert.match(report, /`src\/App\/App\.csproj:3`/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(outParent, { recursive: true, force: true });
  }
});
