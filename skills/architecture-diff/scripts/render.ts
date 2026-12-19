// Optional PNG rendering through an installed render-visual skill.
//
// The renderer is external and optional. The skill calls its two scripts as
// separate Node processes; a missing skill or a refused Mermaid statement is a
// tool error, never a silently blank image.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export interface RenderOptions {
  renderVisualDir: string;
  outDir: string;
  theme: string;
  title: string;
  transparent: boolean;
}

export interface RenderResult {
  html: string;
  png: string;
}

const runNode = (script: string, args: string[]): void => {
  try {
    execFileSync(process.execPath, [script, ...args], {
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const e = error as { stderr?: string | Buffer; stdout?: string | Buffer; message?: string };
    const detail = [e.stderr?.toString().trim(), e.stdout?.toString().trim()].filter(Boolean).join("\n");
    throw new Error(`render-visual failed: ${detail || e.message || "unknown error"}`);
  }
};

export const renderWithRenderVisual = (options: RenderOptions): RenderResult => {
  const root = path.resolve(options.renderVisualDir);
  const mermaidScript = path.join(root, "scripts", "mermaid.mjs");
  const renderScript = path.join(root, "scripts", "render.mjs");
  for (const script of [mermaidScript, renderScript]) {
    if (!fs.existsSync(script)) {
      throw new Error(`render-visual skill not found at ${root}: missing ${script}`);
    }
  }
  const input = path.join(options.outDir, "chart.mmd");
  const html = path.join(options.outDir, "chart.html");
  const png = path.join(options.outDir, "chart.png");
  runNode(mermaidScript, [input, html, "--theme", options.theme, "--title", options.title]);
  const renderArgs = [html, png, "--theme", options.theme];
  if (options.transparent) renderArgs.push("--transparent");
  runNode(renderScript, renderArgs);
  return { html, png };
};
