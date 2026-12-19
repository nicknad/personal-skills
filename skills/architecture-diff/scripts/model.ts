// Domain model, pure graph diff, and contract validation for architecture-diff.
//
// The change statuses are a discriminated union: an added component carries
// only head files, a removed component only base files, and a modified
// component carries the three file deltas. A changed edge always cites the
// import sites that prove it, so no diagram element can exist without evidence.

export const FORMAT_VERSION = 1 as const;
export const EDGE_KIND = "import" as const;
export const EDGE_KINDS = ["import", "crate", "project"] as const;
export type EdgeKind = (typeof EDGE_KINDS)[number];

export type ChangeStatus = "added" | "modified" | "removed";
export type NodeStatus = ChangeStatus | "unchanged";

export interface ImportSite {
  file: string;
  line: number;
  specifier: string;
}

export interface FileEntry {
  path: string;
  sha256: string;
}

export interface GraphComponent {
  id: string;
  files: FileEntry[];
}

export interface GraphEdge {
  kind: EdgeKind;
  from: string;
  to: string;
  sites: ImportSite[];
}

export interface Graph {
  components: GraphComponent[];
  edges: GraphEdge[];
}

export interface AddedComponent {
  id: string;
  status: "added";
  headFiles: FileEntry[];
}

export interface RemovedComponent {
  id: string;
  status: "removed";
  baseFiles: FileEntry[];
}

export interface ModifiedComponent {
  id: string;
  status: "modified";
  baseFiles: FileEntry[];
  headFiles: FileEntry[];
  addedFiles: string[];
  removedFiles: string[];
  changedFiles: string[];
}

export interface UnchangedComponent {
  id: string;
  status: "unchanged";
  files: FileEntry[];
}

export type ComponentChange = AddedComponent | ModifiedComponent | RemovedComponent;
export type DiagramNode = ComponentChange | UnchangedComponent;

export interface AddedEdge {
  kind: EdgeKind;
  from: string;
  to: string;
  status: "added";
  sites: ImportSite[];
}

export interface RemovedEdge {
  kind: EdgeKind;
  from: string;
  to: string;
  status: "removed";
  sites: ImportSite[];
}

export interface ModifiedEdge {
  kind: EdgeKind;
  from: string;
  to: string;
  status: "modified";
  sites: ImportSite[];
  addedSites: ImportSite[];
  removedSites: ImportSite[];
}

export type ChangedEdge = AddedEdge | ModifiedEdge | RemovedEdge;

export interface GraphDiff {
  components: {
    added: AddedComponent[];
    modified: ModifiedComponent[];
    removed: RemovedComponent[];
    unchanged: UnchangedComponent[];
  };
  edges: {
    added: AddedEdge[];
    modified: ModifiedEdge[];
    removed: RemovedEdge[];
    unchanged: GraphEdge[];
  };
}

export interface RevisionInfo {
  revision: string;
  tree: string;
}

export interface SnapshotStats {
  parsedFiles: number;
  skippedLarge: number;
  skippedBinary: number;
  unsupportedLanguages: Record<string, number>;
  unresolvedImports: number;
  externalImports: number;
}

export interface Diagnostic {
  severity: "info" | "warning" | "error";
  code: string;
  message: string;
}

export interface Summary {
  nodes: { added: number; modified: number; removed: number; context: number };
  edges: { added: number; modified: number; removed: number };
  parsedFiles: { base: number; head: number };
  unresolvedImports: { base: number; head: number };
}

export interface ArchitectureDiffResult {
  formatVersion: typeof FORMAT_VERSION;
  base: RevisionInfo;
  head: RevisionInfo;
  configuration: { depth: number; maxFileBytes: number };
  summary: Summary;
  nodes: DiagramNode[];
  edges: ChangedEdge[];
  diagnostics: Diagnostic[];
}

export interface BuildResultInput {
  base: RevisionInfo;
  head: RevisionInfo;
  baseStats: SnapshotStats;
  headStats: SnapshotStats;
  depth: number;
  maxFileBytes: number;
}

export const byText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export const siteCompare = (a: ImportSite, b: ImportSite): number =>
  byText(a.file, b.file) || a.line - b.line || byText(a.specifier, b.specifier);

export const siteKey = (site: ImportSite): string => `${site.file}\0${site.specifier}`;

export const edgeKey = (edge: { kind: EdgeKind; from: string; to: string }): string =>
  `${edge.kind}\0${edge.from}\0${edge.to}`;

export const sortedSites = (sites: ImportSite[]): ImportSite[] => {
  const byKey = new Map<string, ImportSite>();
  for (const site of sites) {
    const key = `${siteKey(site)}\0${site.line}`;
    if (!byKey.has(key)) byKey.set(key, site);
  }
  return [...byKey.values()].sort(siteCompare);
};

const sortedFiles = (files: FileEntry[]): FileEntry[] =>
  [...files].sort((a, b) => byText(a.path, b.path));

const fileMap = (files: FileEntry[]): Map<string, string> =>
  new Map(files.map((file) => [file.path, file.sha256]));

const edgeMap = (edges: GraphEdge[]): Map<string, GraphEdge> => {
  const map = new Map<string, GraphEdge>();
  for (const edge of edges) {
    const key = edgeKey(edge);
    if (map.has(key)) throw new Error(`duplicate graph edge: ${edge.from} -> ${edge.to}`);
    map.set(key, { ...edge, sites: sortedSites(edge.sites) });
  }
  return map;
};

const sameSiteKeys = (base: ImportSite[], head: ImportSite[]): boolean => {
  const a = [...new Set(base.map(siteKey))].sort(byText);
  const b = [...new Set(head.map(siteKey))].sort(byText);
  return a.length === b.length && a.every((key, i) => key === b[i]);
};

const edgeSort = (a: { from: string; to: string }, b: { from: string; to: string }): number =>
  byText(a.from, b.from) || byText(a.to, b.to);

export const diffGraphs = (base: Graph, head: Graph): GraphDiff => {
  const baseComponents = new Map(base.components.map((component) => [component.id, component]));
  const headComponents = new Map(head.components.map((component) => [component.id, component]));
  const ids = [...new Set([...baseComponents.keys(), ...headComponents.keys()])].sort(byText);

  const components: GraphDiff["components"] = {
    added: [],
    modified: [],
    removed: [],
    unchanged: [],
  };

  for (const id of ids) {
    const before = baseComponents.get(id);
    const after = headComponents.get(id);
    if (!before && after) {
      components.added.push({ id, status: "added", headFiles: sortedFiles(after.files) });
    } else if (before && !after) {
      components.removed.push({ id, status: "removed", baseFiles: sortedFiles(before.files) });
    } else if (before && after) {
      const baseFiles = fileMap(before.files);
      const headFiles = fileMap(after.files);
      const addedFiles = [...headFiles.keys()].filter((path) => !baseFiles.has(path)).sort(byText);
      const removedFiles = [...baseFiles.keys()].filter((path) => !headFiles.has(path)).sort(byText);
      const changedFiles = [...headFiles.keys()]
        .filter((path) => baseFiles.has(path) && baseFiles.get(path) !== headFiles.get(path))
        .sort(byText);
      if (addedFiles.length || removedFiles.length || changedFiles.length) {
        components.modified.push({
          id,
          status: "modified",
          baseFiles: sortedFiles(before.files),
          headFiles: sortedFiles(after.files),
          addedFiles,
          removedFiles,
          changedFiles,
        });
      } else {
        components.unchanged.push({ id, status: "unchanged", files: sortedFiles(after.files) });
      }
    }
  }

  const baseEdges = edgeMap(base.edges);
  const headEdges = edgeMap(head.edges);
  const keys = [...new Set([...baseEdges.keys(), ...headEdges.keys()])].sort(byText);
  const edges: GraphDiff["edges"] = { added: [], modified: [], removed: [], unchanged: [] };

  for (const key of keys) {
    const before = baseEdges.get(key);
    const after = headEdges.get(key);
    if (!before && after) {
      edges.added.push({
        kind: after.kind,
        from: after.from,
        to: after.to,
        status: "added",
        sites: after.sites,
      });
    } else if (before && !after) {
      edges.removed.push({
        kind: before.kind,
        from: before.from,
        to: before.to,
        status: "removed",
        sites: before.sites,
      });
    } else if (before && after) {
      if (sameSiteKeys(before.sites, after.sites)) {
        edges.unchanged.push(after);
      } else {
        const beforeKeys = new Set(before.sites.map(siteKey));
        const afterKeys = new Set(after.sites.map(siteKey));
        edges.modified.push({
          kind: after.kind,
          from: after.from,
          to: after.to,
          status: "modified",
          sites: after.sites,
          addedSites: after.sites.filter((site) => !beforeKeys.has(siteKey(site))),
          removedSites: before.sites.filter((site) => !afterKeys.has(siteKey(site))),
        });
      }
    }
  }

  for (const group of [edges.added, edges.modified, edges.removed, edges.unchanged]) {
    group.sort(edgeSort);
  }

  return { components, edges };
};

const STATUS_RANK: Record<NodeStatus, number> = {
  added: 0,
  modified: 1,
  removed: 2,
  unchanged: 3,
};

const mergedCounts = (base: Record<string, number>, head: Record<string, number>): Map<string, number> => {
  const out = new Map<string, number>();
  for (const source of [base, head]) {
    for (const [ext, count] of Object.entries(source)) {
      out.set(ext, (out.get(ext) ?? 0) + count);
    }
  }
  return new Map([...out.entries()].sort(([a], [b]) => byText(a, b)));
};

export const buildResult = (
  baseGraph: Graph,
  headGraph: Graph,
  input: BuildResultInput,
): ArchitectureDiffResult => {
  const diff = diffGraphs(baseGraph, headGraph);
  const changedComponents: ComponentChange[] = [
    ...diff.components.added,
    ...diff.components.modified,
    ...diff.components.removed,
  ];
  const changedEdges: ChangedEdge[] = [
    ...diff.edges.added,
    ...diff.edges.modified,
    ...diff.edges.removed,
  ].sort((a, b) => edgeSort(a, b) || byText(a.status, b.status));
  const endpoints = new Set(changedEdges.flatMap((edge) => [edge.from, edge.to]));
  const context: UnchangedComponent[] = diff.components.unchanged.filter((component) =>
    endpoints.has(component.id),
  );
  const nodes: DiagramNode[] = [...changedComponents, ...context].sort(
    (a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || byText(a.id, b.id),
  );

  const diagnostics: Diagnostic[] = [];
  const unsupported = mergedCounts(
    input.baseStats.unsupportedLanguages,
    input.headStats.unsupportedLanguages,
  );
  if (unsupported.size) {
    const listed = [...unsupported.entries()].map(([ext, count]) => `${ext} x${count}`).join(", ");
    diagnostics.push({
      severity: "info",
      code: "unsupported-languages",
      message: `Ignored unsupported source files: ${listed}.`,
    });
  }
  const skippedLarge = input.baseStats.skippedLarge + input.headStats.skippedLarge;
  if (skippedLarge) {
    diagnostics.push({
      severity: "warning",
      code: "large-files",
      message: `Skipped ${skippedLarge} source files larger than ${input.maxFileBytes} bytes.`,
    });
  }
  const skippedBinary = input.baseStats.skippedBinary + input.headStats.skippedBinary;
  if (skippedBinary) {
    diagnostics.push({
      severity: "warning",
      code: "binary-files",
      message: `Skipped ${skippedBinary} source files that look binary.`,
    });
  }
  const unresolved = input.baseStats.unresolvedImports + input.headStats.unresolvedImports;
  if (unresolved) {
    diagnostics.push({
      severity: "info",
      code: "unresolved-imports",
      message: `${unresolved} relative imports did not resolve to a supported source file.`,
    });
  }
  const external = input.baseStats.externalImports + input.headStats.externalImports;
  if (external) {
    diagnostics.push({
      severity: "info",
      code: "external-imports",
      message: `Ignored ${external} external or bare imports.`,
    });
  }
  if (!changedComponents.length && !changedEdges.length) {
    diagnostics.push({
      severity: "info",
      code: "no-structural-changes",
      message: "No component or import changes were detected between the two revisions.",
    });
  }
  if (changedComponents.length > 12) {
    diagnostics.push({
      severity: "warning",
      code: "too-many-nodes",
      message: `${changedComponents.length} changed components is more than 12; increase --depth to group them or focus on one subsystem.`,
    });
  }

  const result: ArchitectureDiffResult = {
    formatVersion: FORMAT_VERSION,
    base: input.base,
    head: input.head,
    configuration: { depth: input.depth, maxFileBytes: input.maxFileBytes },
    summary: {
      nodes: {
        added: diff.components.added.length,
        modified: diff.components.modified.length,
        removed: diff.components.removed.length,
        context: context.length,
      },
      edges: {
        added: diff.edges.added.length,
        modified: diff.edges.modified.length,
        removed: diff.edges.removed.length,
      },
      parsedFiles: { base: input.baseStats.parsedFiles, head: input.headStats.parsedFiles },
      unresolvedImports: {
        base: input.baseStats.unresolvedImports,
        head: input.headStats.unresolvedImports,
      },
    },
    nodes,
    edges: changedEdges,
    diagnostics,
  };
  validateResult(result);
  return result;
};

const fail = (path: string, problem: string): never => {
  throw new Error(`result ${path}: ${problem}`);
};

const object = (path: string, value: unknown): Record<string, unknown> => {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    fail(path, "expected an object");
  }
  return value as Record<string, unknown>;
};

const string = (path: string, value: unknown, allowEmpty = false): string => {
  if (typeof value !== "string" || (!allowEmpty && !value.length)) fail(path, "expected a non-empty string");
  return value as string;
};

const integer = (path: string, value: unknown, min: number): number => {
  if (typeof value !== "number" || !Number.isInteger(value) || value < min) {
    fail(path, `expected an integer >= ${min}`);
  }
  return value as number;
};

const oneOf = <T extends string>(path: string, value: unknown, allowed: readonly T[]): T => {
  if (typeof value !== "string" || !allowed.includes(value as T)) {
    fail(path, `expected one of ${allowed.join(", ")}`);
  }
  return value as T;
};

const strings = (path: string, value: unknown): string[] => {
  if (!Array.isArray(value)) fail(path, "expected an array");
  return (value as unknown[]).map((entry, i) => string(`${path}[${i}]`, entry));
};

const filesOf = (path: string, value: unknown): FileEntry[] => {
  if (!Array.isArray(value)) fail(path, "expected an array");
  if (!value.length) fail(path, "expected at least one file");
  const files = (value as unknown[]).map((entry, i) => {
    const file = object(`${path}[${i}]`, entry);
    const sha256 = string(`${path}[${i}].sha256`, file.sha256);
    if (!/^[0-9a-f]{64}$/.test(sha256)) fail(`${path}[${i}].sha256`, "expected a sha256 hex digest");
    return { path: string(`${path}[${i}].path`, file.path), sha256 };
  });
  for (let i = 1; i < files.length; i++) {
    if (byText(files[i - 1].path, files[i].path) >= 0) {
      fail(`${path}[${i}].path`, "files must be sorted by unique path");
    }
  }
  return files;
};

const sitesOf = (path: string, value: unknown, requireNonEmpty = true): ImportSite[] => {
  if (!Array.isArray(value)) fail(path, "expected an array");
  if (requireNonEmpty && !value.length) fail(path, "expected at least one import site");
  const sites = (value as unknown[]).map((entry, i) => {
    const site = object(`${path}[${i}]`, entry);
    return {
      file: string(`${path}[${i}].file`, site.file),
      line: integer(`${path}[${i}].line`, site.line, 1),
      specifier: string(`${path}[${i}].specifier`, site.specifier, true),
    };
  });
  for (let i = 1; i < sites.length; i++) {
    if (siteCompare(sites[i - 1], sites[i]) >= 0) {
      fail(`${path}[${i}]`, "sites must be sorted and unique");
    }
  }
  return sites;
};

const revisionOf = (path: string, value: unknown): RevisionInfo => {
  const revision = object(path, value);
  return {
    revision: string(`${path}.revision`, revision.revision),
    tree: string(`${path}.tree`, revision.tree),
  };
};

export const validateResult = (value: unknown): ArchitectureDiffResult => {
  const root = object("$", value);
  if (root.formatVersion !== FORMAT_VERSION) fail("$.formatVersion", `expected ${FORMAT_VERSION}`);
  const base = revisionOf("$.base", root.base);
  const head = revisionOf("$.head", root.head);
  const config = object("$.configuration", root.configuration);
  integer("$.configuration.depth", config.depth, 1);
  integer("$.configuration.maxFileBytes", config.maxFileBytes, 1024);

  if (!Array.isArray(root.nodes)) fail("$.nodes", "expected an array");
  const nodeIds = new Set<string>();
  const nodeCounts = { added: 0, modified: 0, removed: 0, context: 0 };
  (root.nodes as unknown[]).forEach((entry, i) => {
    const path = `$.nodes[${i}]`;
    const node = object(path, entry);
    const status = oneOf(`${path}.status`, node.status, [
      "added",
      "modified",
      "removed",
      "unchanged",
    ] as const);
    const id = string(`${path}.id`, node.id);
    if (nodeIds.has(id)) fail(`${path}.id`, `duplicate node id ${id}`);
    nodeIds.add(id);
    if (status === "added") {
      nodeCounts.added++;
      if ("baseFiles" in node) fail(path, "an added component cannot carry base files");
      filesOf(`${path}.headFiles`, node.headFiles);
    } else if (status === "removed") {
      nodeCounts.removed++;
      if ("headFiles" in node) fail(path, "a removed component cannot carry head files");
      filesOf(`${path}.baseFiles`, node.baseFiles);
    } else if (status === "unchanged") {
      nodeCounts.context++;
      filesOf(`${path}.files`, node.files);
    } else {
      nodeCounts.modified++;
      filesOf(`${path}.baseFiles`, node.baseFiles);
      filesOf(`${path}.headFiles`, node.headFiles);
      const added = strings(`${path}.addedFiles`, node.addedFiles);
      const removed = strings(`${path}.removedFiles`, node.removedFiles);
      const changed = strings(`${path}.changedFiles`, node.changedFiles);
      if (!added.length && !removed.length && !changed.length) {
        fail(path, "a modified component must list at least one file delta");
      }
    }
  });

  if (!Array.isArray(root.edges)) fail("$.edges", "expected an array");
  const edgeKeys = new Set<string>();
  const edgeCounts = { added: 0, modified: 0, removed: 0 };
  (root.edges as unknown[]).forEach((entry, i) => {
    const path = `$.edges[${i}]`;
    const edge = object(path, entry);
    const status = oneOf(`${path}.status`, edge.status, ["added", "modified", "removed"] as const);
    const kind = oneOf(`${path}.kind`, edge.kind, EDGE_KINDS);
    const from = string(`${path}.from`, edge.from);
    const to = string(`${path}.to`, edge.to);
    if (from === to) fail(path, "self edges are not drawn");
    if (!nodeIds.has(from)) fail(`${path}.from`, `missing node ${from}`);
    if (!nodeIds.has(to)) fail(`${path}.to`, `missing node ${to}`);
    const key = edgeKey({ kind, from, to });
    if (edgeKeys.has(key)) fail(path, `duplicate edge ${from} -> ${to}`);
    edgeKeys.add(key);
    edgeCounts[status]++;
    if (status === "modified") {
      sitesOf(`${path}.sites`, edge.sites);
      const addedSites = sitesOf(`${path}.addedSites`, edge.addedSites, false);
      const removedSites = sitesOf(`${path}.removedSites`, edge.removedSites, false);
      if (!addedSites.length && !removedSites.length) {
        fail(path, "a modified edge must list an added or removed site");
      }
    } else {
      sitesOf(`${path}.sites`, edge.sites);
    }
  });

  const summary = object("$.summary", root.summary);
  const nodesSummary = object("$.summary.nodes", summary.nodes);
  if (
    nodesSummary.added !== nodeCounts.added ||
    nodesSummary.modified !== nodeCounts.modified ||
    nodesSummary.removed !== nodeCounts.removed ||
    nodesSummary.context !== nodeCounts.context
  ) {
    fail("$.summary.nodes", "counts do not match the nodes array");
  }
  const edgesSummary = object("$.summary.edges", summary.edges);
  if (
    edgesSummary.added !== edgeCounts.added ||
    edgesSummary.modified !== edgeCounts.modified ||
    edgesSummary.removed !== edgeCounts.removed
  ) {
    fail("$.summary.edges", "counts do not match the edges array");
  }
  const parsedFiles = object("$.summary.parsedFiles", summary.parsedFiles);
  integer("$.summary.parsedFiles.base", parsedFiles.base, 0);
  integer("$.summary.parsedFiles.head", parsedFiles.head, 0);
  const unresolved = object("$.summary.unresolvedImports", summary.unresolvedImports);
  integer("$.summary.unresolvedImports.base", unresolved.base, 0);
  integer("$.summary.unresolvedImports.head", unresolved.head, 0);

  if (!Array.isArray(root.diagnostics)) fail("$.diagnostics", "expected an array");
  (root.diagnostics as unknown[]).forEach((entry, i) => {
    const path = `$.diagnostics[${i}]`;
    const diagnostic = object(path, entry);
    oneOf(`${path}.severity`, diagnostic.severity, ["info", "warning", "error"] as const);
    string(`${path}.code`, diagnostic.code);
    string(`${path}.message`, diagnostic.message);
  });

  return value as ArchitectureDiffResult;
};
