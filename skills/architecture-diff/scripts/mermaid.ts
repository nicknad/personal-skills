// Map the validated result to Mermaid flowchart text.
//
// Every node and edge comes from result.json. The mapper never adds a node,
// edge, or label that the evidence does not contain. Status is carried by text
// badges and line styles, not a hard-coded palette, so light and dark themes
// and the render-visual theme tokens keep control of color.

import type { ArchitectureDiffResult, ChangedEdge, DiagramNode, NodeStatus } from "./model.ts";

export const BADGES: Record<NodeStatus, string | undefined> = {
  added: "NEW",
  modified: "MOD",
  removed: "DEL",
  unchanged: undefined,
};

const ARROWS: Record<ChangedEdge["status"], string> = {
  added: "-->",
  modified: "==>",
  removed: "-.->",
};

const safeLabel = (text: string): string =>
  text
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replaceAll('"', "'")
    .replaceAll("|", "/")
    .replace(/\s+/g, " ")
    .trim();

export const nodeLabel = (node: DiagramNode): string => {
  const badge = BADGES[node.status];
  return safeLabel(badge ? `[${badge}] ${node.id}` : node.id);
};

export const renderMermaid = (result: ArchitectureDiffResult): string => {
  const lines = ["flowchart LR"];
  if (!result.nodes.length) {
    lines.push('  note["No structural changes detected"]');
    return `${lines.join("\n")}\n`;
  }

  const ids = new Map<string, string>();
  result.nodes.forEach((node, index) => ids.set(node.id, `n${index}`));
  for (const node of result.nodes) {
    lines.push(`  ${ids.get(node.id)}["${nodeLabel(node)}"]`);
  }
  for (const edge of result.edges) {
    const from = ids.get(edge.from);
    const to = ids.get(edge.to);
    if (!from || !to) {
      throw new Error(`cannot draw edge ${edge.from} -> ${edge.to}: endpoint is missing from the nodes list`);
    }
    const badge = BADGES[edge.status];
    lines.push(`  ${from} ${ARROWS[edge.status]}|"[${badge}] ${edge.kind}"| ${to}`);
  }
  return `${lines.join("\n")}\n`;
};
