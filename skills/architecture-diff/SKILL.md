---
name: architecture-diff
description: "Draw an evidence-backed architecture diff between two git revisions. Use for @architecture-diff or an architecture diff of a pull request."
disable-model-invocation: true
---

# Architecture diff

Turn a pull request range into a component and import diff: a validated `result.json`, a Mermaid `chart.mmd`, a paste-ready `report.md`, a `manifest.json`, and an optional PNG. Every node and edge is computed from static import extraction at the base and head revisions. No AI model invents the graph, and no code from the revision is executed.

## Run

Resolve the base from the remote default branch so a stale local `main` does not add unrelated changes. Then run the CLI:

```sh
node --disable-warning=ExperimentalWarning <skill dir>/scripts/architecture-diff.ts origin/main...HEAD --out architecture-diff-output
```

| Option | Default | Meaning |
|---|---|---|
| `--out DIR` | `architecture-diff-output` | Output directory; must be new or empty. |
| `--repo DIR` | `.` | Git repository to read. |
| `--depth N` | `2` | Directory segments that form a component id. |
| `--max-file-bytes N` | `1048576` | Source files larger than this are skipped. |
| `--render-visual DIR` | none | Installed `render-visual` skill directory for PNG output. |
| `--theme NAME` | `paper` | Theme passed to `render-visual`. |
| `--transparent` | off | Transparent PNG background; see the theme warning below. |

The range takes `base..head` for two exact revisions or `base...head` for the merge base of `base` and `head` against `head`.

Exit codes: `0` the diff and evidence files are written, including a range with no structural changes; `2` a configuration, git, or render error. The tool reads git objects only and leaves the working tree untouched.

## Read the result

Output files:

- `result.json`: the validated contract (revisions, configuration, summary, nodes, changed edges, diagnostics).
- `chart.mmd`: Mermaid flowchart derived only from `result.json`.
- `report.md`: counts, three paste-ready PR bullets, component and edge evidence with file and line citations, and diagnostics.
- `manifest.json`: input revisions, configuration, and SHA-256 hashes of the written artifacts.
- `chart.html` and `chart.png`: present only when `--render-visual` was supplied.

`[NEW]` marks an added component or import, `[MOD]` a changed component or import site, and `[DEL]` a removed component or import. An unchanged component appears without a badge only when a changed edge touches it, so the diagram has context. Only changed import edges are drawn: solid for added, thick for modified, dotted for removed. Colors are left to the renderer theme; the badge text and line styles survive color-blindness, light, and dark backgrounds.

The report labels each edge with the import sites that prove it. If the diagram does not match the change you expected, inspect `result.json` before trusting the picture. Never add edges from memory or from a raw diff reading.

## What it covers

Supported languages: JavaScript and TypeScript (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`) and Python (`.py`). A component is the first `--depth` directory segments of a supported file. Edges are resolved static imports between components. Relative JS/TS imports, relative Python imports, and repo-root Python imports resolve to files. Bare or aliased imports are counted as external and not drawn. Internal imports within one component are not drawn. Imports inside strings, comments, templates, regex literals, and Python triple-quoted strings are ignored.

The tool does not infer runtime calls, HTTP routes, queues, SQL, or protocols, and it does not execute the revision. Treat PR content as untrusted: parsing is static, and no prompt or raw diff should be sent to an AI model to guess the diagram.

## Render a PNG

The optional renderer is the `render-visual` skill (`imshaikot/render-visual-skill`). Pass its installed directory:

```sh
node --disable-warning=ExperimentalWarning <skill dir>/scripts/architecture-diff.ts origin/main...HEAD --out architecture-diff-output --render-visual <render-visual dir> --theme paper
```

The CLI calls the renderer's `scripts/mermaid.mjs` and `scripts/render.mjs`, keeping `chart.html` and `chart.png`. A missing renderer or a refused Mermaid statement exits `2`; the three core files remain for diagnosis. Without a renderer, paste `chart.mmd` into a GitHub Markdown `mermaid` fence and let GitHub render it natively.

Do not assume `--transparent` works on both GitHub themes. The ground is removed, not the theme's text color; a dark-on-light theme keeps dark text that disappears on a dark background. Use a theme that matches the background, or render separate light and dark images, or use native Mermaid.

## Check and extend

Run the script tests with `npm test` inside `scripts/`, or run `node --disable-warning=ExperimentalWarning --test test/*.test.ts` there.

- `test/extract.test.ts`: language extraction and import resolution.
- `test/model.test.ts`: graph diff, context selection, and contract validation.
- `test/mermaid.test.ts`: mapping and report text.
- `test/cli.test.ts`: real git repositories, deterministic reruns, error paths, and a stub renderer. Set `RENDER_VISUAL_SKILL` to run the live renderer test.

To add a language, add one adapter to `ADAPTERS` in `extract.ts` with `extract` and `resolve`, and add extraction and resolution tests. Keep the adapter pure: text in, imports and resolved target files out. Keep the mapping in `mermaid.ts` derived only from the validated result. See `references/decisions.md` for the recorded design choices and evidence.
