// Human report and paste-ready PR summary, both derived only from the result.

import type {
  ArchitectureDiffResult,
  ChangedEdge,
  ComponentChange,
  DiagramNode,
  ImportSite,
} from "./model.ts";

const BADGES = { added: "NEW", modified: "MOD", removed: "DEL" } as const;
const MAX_SITES = 8;

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? "" : "s"}`;

const listSites = (sites: ImportSite[]): string => {
  const shown = sites.slice(0, MAX_SITES).map((site) => `\`${site.file}:${site.line}\` \`${site.specifier}\``);
  const rest = sites.length - shown.length;
  return rest > 0 ? `${shown.join(", ")}, +${rest} more` : shown.join(", ");
};

const listFiles = (label: string, files: string[]): string | undefined =>
  files.length ? `${label}: ${files.map((file) => `\`${file}\``).join(", ")}` : undefined;

const nodeLine = (node: ComponentChange): string => {
  const head = `- [${BADGES[node.status]}] \`${node.id}\``;
  if (node.status === "added") {
    return `${head} - ${plural(node.headFiles.length, "file")}: ${node.headFiles
      .map((file) => `\`${file.path}\``)
      .join(", ")}`;
  }
  if (node.status === "removed") {
    return `${head} - ${plural(node.baseFiles.length, "file")}: ${node.baseFiles
      .map((file) => `\`${file.path}\``)
      .join(", ")}`;
  }
  const parts = [
    listFiles("added", node.addedFiles),
    listFiles("removed", node.removedFiles),
    listFiles("changed", node.changedFiles),
  ].filter((part): part is string => part !== undefined);
  return `${head} - ${parts.join("; ")}`;
};

const edgeLine = (edge: ChangedEdge): string => {
  const head = `- [${BADGES[edge.status]}] \`${edge.from}\` -> \`${edge.to}\` (${edge.kind})`;
  if (edge.status === "modified") {
    const parts = [
      edge.addedSites.length ? `added ${listSites(edge.addedSites)}` : undefined,
      edge.removedSites.length ? `removed ${listSites(edge.removedSites)}` : undefined,
    ].filter((part): part is string => part !== undefined);
    return `${head} - ${parts.join("; ")}`;
  }
  return `${head} - ${listSites(edge.sites)}`;
};

const describeGroup = (
  components: string[],
  edges: number,
  componentWord: string,
): string => {
  const parts: string[] = [];
  if (components.length) {
    parts.push(`${plural(components.length, componentWord)}: ${components.map((id) => `\`${id}\``).join(", ")}`);
  }
  if (edges) parts.push(edges === 1 ? "1 import dependency" : `${edges} import dependencies`);
  return parts.length ? parts.join("; ") : "none";
};

export const prBullets = (result: ArchitectureDiffResult): string[] => {
  const addedNodes = result.nodes.filter((node) => node.status === "added").map((node) => node.id);
  const modifiedNodes = result.nodes.filter((node) => node.status === "modified").map((node) => node.id);
  const removedNodes = result.nodes.filter((node) => node.status === "removed").map((node) => node.id);
  return [
    `- Added: ${describeGroup(addedNodes, result.summary.edges.added, "component")}.`,
    `- Modified: ${describeGroup(modifiedNodes, result.summary.edges.modified, "component")}.`,
    `- Removed: ${describeGroup(removedNodes, result.summary.edges.removed, "component")}.`,
  ];
};

export const renderReport = (result: ArchitectureDiffResult): string => {
  const lines: string[] = [];
  lines.push("# Architecture diff", "");
  lines.push(`- Base: \`${result.base.revision}\` (tree \`${result.base.tree}\`)`);
  lines.push(`- Head: \`${result.head.revision}\` (tree \`${result.head.tree}\`)`);
  lines.push(`- Module depth: ${result.configuration.depth}`, "");
  lines.push("## Summary", "");
  lines.push(
    `- Components: ${result.summary.nodes.added} added, ${result.summary.nodes.modified} modified, ${result.summary.nodes.removed} removed (${result.summary.nodes.context} unchanged context nodes).`,
  );
  lines.push(
    `- Import dependencies: ${result.summary.edges.added} added, ${result.summary.edges.modified} modified, ${result.summary.edges.removed} removed.`,
  );
  lines.push(
    `- Parsed files: ${result.summary.parsedFiles.base} at base, ${result.summary.parsedFiles.head} at head. Unresolved relative imports: ${result.summary.unresolvedImports.base} at base, ${result.summary.unresolvedImports.head} at head.`,
    "",
  );
  lines.push("## PR summary", "");
  lines.push(...prBullets(result), "");

  lines.push("## Components", "");
  const changed = result.nodes.filter((node): node is ComponentChange => node.status !== "unchanged");
  if (changed.length) {
    for (const node of changed) lines.push(nodeLine(node));
  } else {
    lines.push("No changed components.");
  }
  const context = result.nodes.filter((node) => node.status === "unchanged");
  if (context.length) {
    lines.push("", `Context nodes: ${context.map((node: DiagramNode) => `\`${node.id}\``).join(", ")}`);
  }
  lines.push("");

  lines.push("## Dependencies", "");
  if (result.edges.length) {
    for (const edge of result.edges) lines.push(edgeLine(edge));
  } else {
    lines.push("No changed import dependencies.");
  }
  lines.push("");

  lines.push("## Diagnostics", "");
  if (result.diagnostics.length) {
    for (const diagnostic of result.diagnostics) {
      lines.push(`- ${diagnostic.severity} \`${diagnostic.code}\`: ${diagnostic.message}`);
    }
  } else {
    lines.push("No diagnostics.");
  }
  return `${lines.join("\n")}\n`;
};
