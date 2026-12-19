import type {
  BuildResultInput,
  Graph,
  GraphComponent,
  GraphEdge,
  ImportSite,
  SnapshotStats,
} from "../model.ts";
import { buildResult } from "../model.ts";

export const sha = (tag: string): string => tag.padEnd(64, "0");

export const filesOf = (entries: Record<string, string>): GraphComponent["files"] =>
  Object.entries(entries)
    .map(([path, tag]) => ({ path, sha256: sha(tag) }))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));

export const site = (file: string, line: number, specifier: string): ImportSite => ({
  file,
  line,
  specifier,
});

export const edge = (from: string, to: string, sites: ImportSite[]): GraphEdge => ({
  kind: "import",
  from,
  to,
  sites,
});

export const emptyStats = (parsedFiles = 0): SnapshotStats => ({
  parsedFiles,
  skippedLarge: 0,
  skippedBinary: 0,
  unsupportedLanguages: {},
  unresolvedImports: 0,
  externalImports: 0,
});

export const resultOf = (base: Graph, head: Graph): ReturnType<typeof buildResult> => {
  const input: BuildResultInput = {
    base: { revision: "a".repeat(40), tree: "b".repeat(40) },
    head: { revision: "c".repeat(40), tree: "d".repeat(40) },
    baseStats: emptyStats(base.components.length),
    headStats: emptyStats(head.components.length),
    depth: 2,
    maxFileBytes: 1048576,
  };
  return buildResult(base, head, input);
};

export const sampleGraphs = (): { base: Graph; head: Graph } => {
  const base: Graph = {
    components: [
      { id: "src/core", files: filesOf({ "src/core/a.ts": "a1" }) },
      { id: "src/old", files: filesOf({ "src/old/x.ts": "b1" }) },
      { id: "src/web", files: filesOf({ "src/web/page.ts": "c1" }) },
      { id: "src/shared", files: filesOf({ "src/shared/u.ts": "d1" }) },
    ],
    edges: [
      edge("src/shared", "src/core", [site("src/shared/u.ts", 1, "../core")]),
      edge("src/web", "src/old", [site("src/web/page.ts", 2, "../old/x")]),
      edge("src/web", "src/shared", [site("src/web/page.ts", 3, "../shared/u")]),
      edge("src/core", "src/web", [site("src/core/a.ts", 1, "../web/page")]),
    ],
  };
  const head: Graph = {
    components: [
      { id: "src/core", files: filesOf({ "src/core/a.ts": "a2" }) },
      { id: "src/api", files: filesOf({ "src/api/new.ts": "e1" }) },
      { id: "src/web", files: filesOf({ "src/web/page.ts": "c1" }) },
      { id: "src/shared", files: filesOf({ "src/shared/u.ts": "d1" }) },
    ],
    edges: [
      edge("src/api", "src/core", [site("src/api/new.ts", 1, "../core/a")]),
      edge("src/shared", "src/core", [site("src/shared/u.ts", 5, "../core")]),
      edge("src/web", "src/shared", [site("src/web/page.ts", 3, "../shared/u")]),
      edge("src/core", "src/web", [
        site("src/core/a.ts", 1, "../web/page"),
        site("src/core/b.ts", 2, "../web/page"),
      ]),
    ],
  };
  return { base, head };
};
