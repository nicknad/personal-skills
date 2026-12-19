// Read two git revisions and build deterministic component/import graphs.
//
// The tool reads git objects only. It never checks out files, runs project
// code, installs dependencies, or evaluates PR content.

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import {
  byText,
  EDGE_KIND,
  sortedSites,
  type FileEntry,
  type Graph,
  type GraphComponent,
  type GraphEdge,
  type RevisionInfo,
  type SnapshotStats,
} from "./model.ts";
import type { LanguageAdapter, LanguageAnalyzer } from "./language.ts";
import { jsAdapter } from "./languages/js.ts";
import { pythonAdapter } from "./languages/python.ts";
import { csharpAdapter } from "./languages/csharp.ts";
import { rustAdapter } from "./languages/rust.ts";

export type {
  AnalyzerInput,
  LanguageAdapter,
  LanguageAnalyzer,
  ManifestEdge,
  RawImport,
  Resolution,
} from "./language.ts";

export const ADAPTERS: LanguageAdapter[] = [jsAdapter, pythonAdapter, rustAdapter, csharpAdapter];

export const SUPPORTED_EXTENSIONS = ADAPTERS.flatMap((adapter) => adapter.extensions);

const adapterFor = (filePath: string): LanguageAdapter | undefined => {
  const ext = posix.extname(filePath).toLowerCase();
  return ADAPTERS.find((adapter) => adapter.extensions.includes(ext));
};

const UNSUPPORTED_SOURCE_EXTENSIONS = new Set([
  ".go", ".java", ".kt", ".kts", ".rb", ".swift", ".php", ".c", ".cc",
  ".cpp", ".cxx", ".h", ".hpp", ".scala", ".m", ".mm", ".lua", ".pl", ".r", ".ex",
  ".exs", ".dart", ".vue", ".svelte",
]);

export const componentIdOf = (filePath: string, depth: number): string => {
  const dir = posix.dirname(filePath);
  if (dir === ".") return ".";
  return dir.split("/").slice(0, Math.max(1, depth)).join("/");
};

const git = (repo: string, args: string[], encoding: "utf8" | "buffer", input?: string): string | Buffer => {
  try {
    return execFileSync("git", ["-C", repo, ...args], {
      encoding: encoding === "utf8" ? "utf8" : undefined,
      input,
      maxBuffer: 512 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    const e = error as { stderr?: string | Buffer; message?: string };
    const stderr = e.stderr ? e.stderr.toString().trim() : "";
    throw new Error(`git ${args.join(" ")} failed: ${stderr || e.message || "unknown error"}`);
  }
};

const gitText = (repo: string, args: string[]): string => (git(repo, args, "utf8") as string).trim();
const gitBuffer = (repo: string, args: string[], input?: string): Buffer =>
  git(repo, args, "buffer", input) as Buffer;

// Read many blobs with two git processes instead of one per file. Batch-check
// first lets us skip oversized blobs before their bytes are read.
const blobSizes = (repo: string, oids: string[]): Map<string, number> => {
  const sizes = new Map<string, number>();
  if (!oids.length) return sizes;
  const input = `${oids.join("\n")}\n`;
  const lines = (git(repo, ["cat-file", "--batch-check"], "utf8", input) as string)
    .trim()
    .split(/\r?\n/);
  if (lines.length !== oids.length) {
    throw new Error(`git cat-file --batch-check returned ${lines.length} rows for ${oids.length} objects`);
  }
  for (let i = 0; i < oids.length; i++) {
    const [oid, type, sizeText] = lines[i].split(" ");
    if (oid !== oids[i] || type !== "blob" || !/^\d+$/.test(sizeText ?? "")) {
      throw new Error(`git could not read blob ${oids[i]}: ${lines[i]}`);
    }
    sizes.set(oid, Number(sizeText));
  }
  return sizes;
};

const blobContents = (repo: string, oids: string[]): Map<string, Buffer> => {
  const blobs = new Map<string, Buffer>();
  if (!oids.length) return blobs;
  const input = `${oids.join("\n")}\n`;
  const output = gitBuffer(repo, ["cat-file", "--batch"], input);
  let offset = 0;
  for (const oid of oids) {
    const newline = output.indexOf(0x0a, offset);
    if (newline < 0) throw new Error(`git cat-file --batch ended before ${oid}`);
    const header = output.subarray(offset, newline).toString("utf8");
    const [gotOid, type, sizeText] = header.split(" ");
    if (gotOid !== oid || type !== "blob" || !/^\d+$/.test(sizeText ?? "")) {
      throw new Error(`git cat-file --batch returned an unexpected header for ${oid}: ${header}`);
    }
    const size = Number(sizeText);
    const start = newline + 1;
    const end = start + size;
    if (end > output.length) throw new Error(`git cat-file --batch truncated ${oid}`);
    blobs.set(oid, output.subarray(start, end));
    offset = end + 1;
  }
  return blobs;
};

export interface RangeSpec {
  base: string;
  head: string;
  triple: boolean;
}

export const parseRange = (range: string): RangeSpec => {
  if (range.includes("...")) {
    const parts = range.split("...");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new Error(`Invalid revision range: ${range}. Use base...head or base..head.`);
    }
    return { base: parts[0], head: parts[1], triple: true };
  }
  const parts = range.split("..");
  if (parts.length === 2 && parts[0] && parts[1]) {
    return { base: parts[0], head: parts[1], triple: false };
  }
  throw new Error(`Invalid revision range: ${range}. Use base...head or base..head.`);
};

export const resolveRange = (repo: string, range: string): { base: RevisionInfo; head: RevisionInfo } => {
  const spec = parseRange(range);
  const headRevision = gitText(repo, ["rev-parse", "--verify", `${spec.head}^{commit}`]);
  const baseRevision = spec.triple
    ? gitText(repo, ["merge-base", spec.base, spec.head])
    : gitText(repo, ["rev-parse", "--verify", `${spec.base}^{commit}`]);
  const treeOf = (revision: string) => gitText(repo, ["rev-parse", `${revision}^{tree}`]);
  return {
    base: { revision: baseRevision, tree: treeOf(baseRevision) },
    head: { revision: headRevision, tree: treeOf(headRevision) },
  };
};

export interface Snapshot {
  revision: string;
  tree: string;
  graph: Graph;
  stats: SnapshotStats;
}

export interface SnapshotOptions {
  depth: number;
  maxFileBytes: number;
}

interface TreeEntry {
  mode: string;
  type: string;
  oid: string;
  path: string;
}

const listTree = (repo: string, tree: string): TreeEntry[] => {
  const output = gitBuffer(repo, ["ls-tree", "-r", "-z", tree]).toString("utf8");
  const entries: TreeEntry[] = [];
  for (const record of output.split("\0")) {
    if (!record) continue;
    const tab = record.indexOf("\t");
    if (tab < 0) continue;
    const [mode, type, oid] = record.slice(0, tab).split(" ");
    entries.push({ mode, type, oid, path: record.slice(tab + 1) });
  }
  return entries.sort((a, b) => byText(a.path, b.path));
};

interface SourceItem {
  item: TreeEntry;
  adapter: LanguageAdapter;
}

interface ManifestItem {
  item: TreeEntry;
  adapters: LanguageAdapter[];
}

export const buildSnapshot = (
  repo: string,
  revision: string,
  tree: string,
  options: SnapshotOptions,
): Snapshot => {
  const stats: SnapshotStats = {
    parsedFiles: 0,
    skippedLarge: 0,
    skippedBinary: 0,
    unsupportedLanguages: {},
    unresolvedImports: 0,
    externalImports: 0,
  };
  const sources: SourceItem[] = [];
  const manifests: ManifestItem[] = [];
  const allPaths = new Set<string>();

  for (const item of listTree(repo, tree)) {
    if (item.type !== "blob" || (item.mode !== "100644" && item.mode !== "100755")) continue;
    allPaths.add(item.path);
    const adapter = adapterFor(item.path);
    if (adapter) {
      sources.push({ item, adapter });
    } else {
      const ext = posix.extname(item.path).toLowerCase();
      if (UNSUPPORTED_SOURCE_EXTENSIONS.has(ext)) {
        stats.unsupportedLanguages[ext] = (stats.unsupportedLanguages[ext] ?? 0) + 1;
      }
    }
    const matching = ADAPTERS.filter((candidate) => candidate.manifests?.(item.path));
    if (matching.length) manifests.push({ item, adapters: matching });
  }

  const uniqueOids = [...new Set([...sources, ...manifests].map(({ item }) => item.oid))].sort(byText);
  const sizes = blobSizes(repo, uniqueOids);
  const wanted = uniqueOids.filter((oid) => (sizes.get(oid) ?? 0) <= options.maxFileBytes);
  const blobs = blobContents(repo, wanted);

  const files = new Map<string, { entry: FileEntry; text: string }>();
  for (const { item } of sources) {
    const bytes = blobs.get(item.oid);
    if (!bytes) {
      stats.skippedLarge++;
      continue;
    }
    if (bytes.includes(0)) {
      stats.skippedBinary++;
      continue;
    }
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    files.set(item.path, {
      entry: { path: item.path, sha256: createHash("sha256").update(bytes).digest("hex") },
      text,
    });
  }
  stats.parsedFiles = files.size;

  const textsByAdapter = new Map<string, Map<string, string>>();
  const manifestsByAdapter = new Map<string, Map<string, string>>();
  for (const adapter of ADAPTERS) {
    textsByAdapter.set(adapter.id, new Map());
    manifestsByAdapter.set(adapter.id, new Map());
  }
  for (const [filePath, { text }] of files) {
    const adapter = adapterFor(filePath);
    if (adapter) textsByAdapter.get(adapter.id)!.set(filePath, text);
  }
  for (const { item, adapters } of manifests) {
    const bytes = blobs.get(item.oid);
    if (!bytes || bytes.includes(0)) continue;
    const text = bytes.toString("utf8").replace(/^\uFEFF/, "");
    for (const adapter of adapters) manifestsByAdapter.get(adapter.id)!.set(item.path, text);
  }

  const analyzers = new Map<string, LanguageAnalyzer>();
  for (const adapter of ADAPTERS) {
    const adapterFiles = textsByAdapter.get(adapter.id)!;
    if (!adapterFiles.size) continue;
    analyzers.set(
      adapter.id,
      adapter.createAnalyzer({
        files: adapterFiles,
        paths: allPaths,
        manifests: manifestsByAdapter.get(adapter.id)!,
      }),
    );
  }

  const componentFiles = new Map<string, FileEntry[]>();
  for (const [filePath, { entry }] of files) {
    const id = componentIdOf(filePath, options.depth);
    const list = componentFiles.get(id) ?? [];
    list.push(entry);
    componentFiles.set(id, list);
  }

  const evidence = new Map<string, GraphEdge>();
  const addSite = (kind: GraphEdge["kind"], from: string, to: string, site: GraphEdge["sites"][number]) => {
    if (to === from) return;
    const key = `${kind}\0${from}\0${to}`;
    let edge = evidence.get(key);
    if (!edge) {
      edge = { kind, from, to, sites: [] };
      evidence.set(key, edge);
    }
    edge.sites.push(site);
  };

  for (const [filePath, { text }] of files) {
    const adapter = adapterFor(filePath);
    if (!adapter) continue;
    const analyzer = analyzers.get(adapter.id);
    if (!analyzer) continue;
    const from = componentIdOf(filePath, options.depth);
    for (const raw of analyzer.extract(filePath, text)) {
      const resolution = analyzer.resolve(filePath, raw);
      if (resolution.status === "external") {
        stats.externalImports++;
        continue;
      }
      if (resolution.status === "unresolved" || !resolution.targets.length) {
        stats.unresolvedImports++;
        continue;
      }
      for (const targetFile of resolution.targets) {
        addSite(EDGE_KIND, from, componentIdOf(targetFile, options.depth), {
          file: filePath,
          line: raw.line,
          specifier: raw.specifier,
        });
      }
    }
  }

  for (const analyzer of analyzers.values()) {
    for (const edge of analyzer.manifestEdges?.() ?? []) {
      const from = componentIdOf(edge.file, options.depth);
      const to = componentIdOf(edge.targetFile, options.depth);
      addSite(edge.kind, from, to, { file: edge.file, line: edge.line, specifier: edge.specifier });
    }
  }

  const components: GraphComponent[] = [...componentFiles.entries()]
    .map(([id, list]) => ({
      id,
      files: list.sort((a, b) => byText(a.path, b.path)),
    }))
    .sort((a, b) => byText(a.id, b.id));

  const edges: GraphEdge[] = [...evidence.values()]
    .map((edge) => ({ ...edge, sites: sortedSites(edge.sites) }))
    .sort((a, b) => byText(a.from, b.from) || byText(a.to, b.to) || byText(a.kind, b.kind));

  return { revision, tree, graph: { components, edges }, stats };
};
