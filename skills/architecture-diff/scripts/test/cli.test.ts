import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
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

const makeRepo = (): { dir: string; base: string; head: string } => {
  const dir = mkdtempSync(path.join(tmpdir(), "architecture-diff-repo-"));
  git(dir, "init", "-q");
  git(dir, "config", "user.email", "test@example.com");
  git(dir, "config", "user.name", "Test User");
  git(dir, "checkout", "-q", "-b", "main");
  write(dir, "src/core/core.ts", "export const core = 1;\n");
  write(dir, "src/web/page.ts", 'import { core } from "../core/core";\nimport { old } from "../legacy/old";\n');
  write(dir, "src/legacy/old.ts", "export const old = 1;\n");
  write(dir, "src/shared/util.ts", "export const util = 2;\n");
  write(dir, "README.md", "# Fixture\n");
  git(dir, "add", ".");
  git(dir, "commit", "-q", "-m", "base");
  const base = git(dir, "rev-parse", "HEAD");

  git(dir, "checkout", "-q", "-b", "feature");
  write(dir, "src/api/handler.ts", 'import { core } from "../core/core";\nexport const handler = core;\n');
  write(dir, "src/core/core.ts", "export const core = 2;\n");
  write(
    dir,
    "src/web/page.ts",
    'import { core } from "../core/core";\nimport { util } from "../shared/util";\n',
  );
  fs.rmSync(path.join(dir, "src/legacy/old.ts"));
  git(dir, "add", "-A");
  git(dir, "commit", "-q", "-m", "head");
  const head = git(dir, "rev-parse", "HEAD");
  return { dir, base, head };
};

const runCli = (args: string[]) =>
  spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", cli, ...args], {
    encoding: "utf8",
  });

const readJson = (file: string) => JSON.parse(fs.readFileSync(file, "utf8"));
const digest = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

test("CLI writes a verified diff, report, chart, and manifest without touching the repo", () => {
  const repo = makeRepo();
  const outParent = mkdtempSync(path.join(tmpdir(), "architecture-diff-out-"));
  const out = path.join(outParent, "out");
  try {
    const before = git(repo.dir, "status", "--porcelain");
    const result = runCli([`${repo.base}..${repo.head}`, "--repo", repo.dir, "--out", out]);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readJson(path.join(out, "result.json")).summary.nodes.added, 1);
    assert.equal(git(repo.dir, "status", "--porcelain"), before);

    const data = readJson(path.join(out, "result.json"));
    assert.equal(data.formatVersion, 1);
    assert.deepEqual(
      data.nodes.map((node: { status: string; id: string }) => `${node.status}:${node.id}`),
      [
        "added:src/api",
        "modified:src/core",
        "modified:src/web",
        "removed:src/legacy",
        "unchanged:src/shared",
      ],
    );
    assert.deepEqual(
      data.edges.map((edge: { status: string; from: string; to: string }) => `${edge.status}:${edge.from}->${edge.to}`),
      ["added:src/api->src/core", "removed:src/web->src/legacy", "added:src/web->src/shared"],
    );

    const chart = fs.readFileSync(path.join(out, "chart.mmd"), "utf8");
    assert.match(chart, /\[NEW\] src\/api/);
    assert.match(chart, /\[MOD\] src\/web/);
    assert.match(chart, /\[DEL\] src\/legacy/);
    assert.match(chart, /\[NEW\] import/);
    assert.match(chart, /\[DEL\] import/);
    assert.match(chart, /n\d+ -\.->/);

    const report = fs.readFileSync(path.join(out, "report.md"), "utf8");
    assert.match(report, /## PR summary/);
    assert.match(report, /- Added: 1 component: `src\/api`; 2 import dependencies\./);
    assert.match(report, /- Removed: 1 component: `src\/legacy`; 1 import dependency\./);

    const manifest = readJson(path.join(out, "manifest.json"));
    assert.equal(manifest.tool, "architecture-diff");
    assert.deepEqual(
      manifest.artifacts.map((artifact: { path: string }) => artifact.path),
      ["chart.mmd", "report.md", "result.json"],
    );
    for (const artifact of manifest.artifacts) {
      assert.equal(artifact.sha256, digest(path.join(out, artifact.path)));
    }

    const out2 = path.join(outParent, "out2");
    const second = runCli([`${repo.base}...${repo.head}`, "--repo", repo.dir, "--out", out2]);
    assert.equal(second.status, 0, second.stderr);
    for (const file of ["result.json", "chart.mmd", "report.md", "manifest.json"]) {
      assert.deepEqual(fs.readFileSync(path.join(out, file)), fs.readFileSync(path.join(out2, file)), file);
    }
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(outParent, { recursive: true, force: true });
  }
});

test("CLI handles a no-change range and malformed invocations", () => {
  const repo = makeRepo();
  const outParent = mkdtempSync(path.join(tmpdir(), "architecture-diff-out-"));
  try {
    const same = runCli([`${repo.head}..${repo.head}`, "--repo", repo.dir, "--out", path.join(outParent, "same")]);
    assert.equal(same.status, 0, same.stderr);
    const data = readJson(path.join(outParent, "same", "result.json"));
    assert.deepEqual(data.nodes, []);
    assert.deepEqual(data.edges, []);
    assert.ok(data.diagnostics.some((d: { code: string }) => d.code === "no-structural-changes"));
    assert.match(fs.readFileSync(path.join(outParent, "same", "chart.mmd"), "utf8"), /No structural changes detected/);

    const badRange = runCli(["nope..head", "--repo", repo.dir, "--out", path.join(outParent, "bad")]);
    assert.equal(badRange.status, 2);
    assert.match(badRange.stderr, /error:/);

    const missingRange = runCli(["--repo", repo.dir]);
    assert.equal(missingRange.status, 2);

    const badDepth = runCli([`${repo.base}..${repo.head}`, "--repo", repo.dir, "--depth", "0", "--out", path.join(outParent, "d")]);
    assert.equal(badDepth.status, 2);
    assert.match(badDepth.stderr, /--depth/);

    fs.mkdirSync(path.join(outParent, "occupied"));
    fs.writeFileSync(path.join(outParent, "occupied", "file.txt"), "x");
    const occupied = runCli([`${repo.base}..${repo.head}`, "--repo", repo.dir, "--out", path.join(outParent, "occupied")]);
    assert.equal(occupied.status, 2);
    assert.match(occupied.stderr, /new or empty/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(outParent, { recursive: true, force: true });
  }
});

test("CLI calls an external render-visual skill and records its artifacts", () => {
  const repo = makeRepo();
  const outParent = mkdtempSync(path.join(tmpdir(), "architecture-diff-out-"));
  const fake = path.join(outParent, "render-visual");
  fs.mkdirSync(path.join(fake, "scripts"), { recursive: true });
  fs.writeFileSync(
    path.join(fake, "scripts", "mermaid.mjs"),
    'import fs from "node:fs"; const [input, output] = process.argv.slice(2); fs.writeFileSync(output, fs.readFileSync(input, "utf8"));\n',
  );
  fs.writeFileSync(
    path.join(fake, "scripts", "render.mjs"),
    'import fs from "node:fs"; const [input, output] = process.argv.slice(2); fs.writeFileSync(output, "Png:" + fs.readFileSync(input, "utf8"));\n',
  );
  try {
    const out = path.join(outParent, "out");
    const result = runCli([
      `${repo.base}..${repo.head}`,
      "--repo", repo.dir,
      "--out", out,
      "--render-visual", fake,
      "--theme", "paper",
      "--transparent",
    ]);
    assert.equal(result.status, 0, result.stderr);
    assert.match(fs.readFileSync(path.join(out, "chart.png"), "utf8"), /^Png:flowchart LR/);
    const manifest = readJson(path.join(out, "manifest.json"));
    assert.deepEqual(
      manifest.artifacts.map((artifact: { path: string }) => artifact.path),
      ["chart.html", "chart.mmd", "chart.png", "report.md", "result.json"],
    );

    const missing = runCli([
      `${repo.base}..${repo.head}`,
      "--repo", repo.dir,
      "--out", path.join(outParent, "missing"),
      "--render-visual", path.join(outParent, "nope"),
    ]);
    assert.equal(missing.status, 2);
    assert.match(missing.stderr, /render-visual skill not found/);
  } finally {
    rmSync(repo.dir, { recursive: true, force: true });
    rmSync(outParent, { recursive: true, force: true });
  }
});

test(
  "CLI renders a real PNG through installed render-visual",
  { skip: !process.env.RENDER_VISUAL_SKILL },
  () => {
    const repo = makeRepo();
    const outParent = mkdtempSync(path.join(tmpdir(), "architecture-diff-out-"));
    try {
      const out = path.join(outParent, "out");
      const result = runCli([
        `${repo.base}..${repo.head}`,
        "--repo", repo.dir,
        "--out", out,
        "--render-visual", process.env.RENDER_VISUAL_SKILL!,
        "--theme", "paper",
        "--transparent",
      ]);
      assert.equal(result.status, 0, result.stderr);
      const png = fs.readFileSync(path.join(out, "chart.png"));
      assert.ok(png.length > 1000, "PNG should not be a tiny placeholder");
    } finally {
      rmSync(repo.dir, { recursive: true, force: true });
      rmSync(outParent, { recursive: true, force: true });
    }
  },
);
