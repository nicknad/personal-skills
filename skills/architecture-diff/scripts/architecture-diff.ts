#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { buildManifest, hashFile, serializeManifest, serializeResult } from "./evidence.ts";
import { buildSnapshot, resolveRange } from "./extract.ts";
import { renderMermaid } from "./mermaid.ts";
import { buildResult } from "./model.ts";
import { renderWithRenderVisual } from "./render.ts";
import { renderReport } from "./report.ts";

const USAGE = `Usage: architecture-diff <base..head|base...head> [options]

Draw a deterministic architecture diff between two git revisions.
  --out DIR             Output directory (must be new or empty). Default: architecture-diff-output
  --repo DIR            Git repository to read. Default: .
  --depth N             Directory depth that forms a component id. Default: 2
  --max-file-bytes N    Skip source files larger than N bytes. Default: 1048576
  --render-visual DIR   Installed render-visual skill directory; also writes chart.png
  --theme NAME          Theme passed to render-visual. Default: paper
  --transparent         Render the PNG with a transparent background
  --help                Print this help

Exit code: 0 when the diff is written, 2 on a configuration, git, or render error.`;

const parseInteger = (raw: string | undefined, name: string, min: number, max: number): number => {
  if (raw === undefined || !/^\d+$/.test(raw)) throw new Error(`${name} must be an integer.`);
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be between ${min} and ${max}.`);
  }
  return value;
};

const ensureEmptyOut = (outDir: string): void => {
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
    return;
  }
  if (!fs.statSync(outDir).isDirectory()) {
    throw new Error(`Output path exists and is not a directory: ${outDir}`);
  }
  if (fs.readdirSync(outDir).length) {
    throw new Error(`Output directory must be new or empty: ${outDir}`);
  }
};

const main = (argv: string[]): number => {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: "string", default: "architecture-diff-output" },
      repo: { type: "string", default: "." },
      depth: { type: "string", default: "2" },
      "max-file-bytes": { type: "string", default: "1048576" },
      "render-visual": { type: "string" },
      theme: { type: "string", default: "paper" },
      transparent: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (values.help) {
    console.log(USAGE);
    return 0;
  }
  if (positionals.length !== 1) {
    throw new Error("Give one revision range, such as origin/main...HEAD or main..feature.");
  }
  const outArg = values.out as string;
  const repoArg = values.repo as string;
  const depth = parseInteger(values.depth as string, "--depth", 1, 64);
  const maxFileBytes = parseInteger(values["max-file-bytes"] as string, "--max-file-bytes", 1024, 1024 * 1024 * 1024);
  const theme = values.theme as string;
  if (!/^[a-z][a-z0-9-]*$/.test(theme)) throw new Error("--theme must be a lowercase theme name.");
  const renderVisualDir = values["render-visual"] as string | undefined;

  const repo = path.resolve(repoArg);
  const outDir = path.resolve(outArg);
  const range = resolveRange(repo, positionals[0]);
  const options = { depth, maxFileBytes };
  const baseSnapshot = buildSnapshot(repo, range.base.revision, range.base.tree, options);
  const headSnapshot = buildSnapshot(repo, range.head.revision, range.head.tree, options);
  const result = buildResult(baseSnapshot.graph, headSnapshot.graph, {
    base: range.base,
    head: range.head,
    baseStats: baseSnapshot.stats,
    headStats: headSnapshot.stats,
    depth,
    maxFileBytes,
  });

  const resultJson = serializeResult(result);
  const mermaidText = renderMermaid(result);
  const report = renderReport(result);

  ensureEmptyOut(outDir);
  const write = (name: string, content: string) => fs.writeFileSync(path.join(outDir, name), content, "utf8");
  write("result.json", resultJson);
  write("chart.mmd", mermaidText);
  write("report.md", report);
  const artifacts = ["result.json", "chart.mmd", "report.md"];

  let pngPath: string | undefined;
  if (renderVisualDir !== undefined) {
    const rgb = `${result.base.revision.slice(0, 7)}..${result.head.revision.slice(0, 7)}`;
    const rendered = renderWithRenderVisual({
      renderVisualDir,
      outDir,
      theme,
      title: `Architecture diff ${rgb}`,
      transparent: values.transparent === true,
    });
    artifacts.push(path.basename(rendered.html), path.basename(rendered.png));
    pngPath = rendered.png;
  }

  const manifest = buildManifest(result, artifacts, (file) => hashFile(path.join(outDir, file)));
  write("manifest.json", serializeManifest(manifest));

  console.log(`Wrote ${outDir}`);
  console.log(`  range: ${result.base.revision.slice(0, 7)}..${result.head.revision.slice(0, 7)} (depth ${depth})`);
  console.log(
    `  components: ${result.summary.nodes.added} added, ${result.summary.nodes.modified} modified, ${result.summary.nodes.removed} removed, ${result.summary.nodes.context} context`,
  );
  console.log(
    `  dependencies: ${result.summary.edges.added} added, ${result.summary.edges.modified} modified, ${result.summary.edges.removed} removed`,
  );
  for (const diagnostic of result.diagnostics) {
    console.log(`  ${diagnostic.severity}: ${diagnostic.message}`);
  }
  console.log(`  files: result.json, chart.mmd, report.md, manifest.json${pngPath ? ", chart.html, chart.png" : ""}`);
  return 0;
};

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`error: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 2;
}
