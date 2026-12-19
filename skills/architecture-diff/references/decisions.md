# Architecture diff decisions

Status: accepted, 2026-12-19.

## What was tested

The starting hypothesis was a pasted workflow that turned a PR diff into an architecture PNG with `render-visual-skill`. Its facts were checked against the `skill` branch of `imshaikot/render-visual-skill` (`ba971a5`) and against real runs on 2026-12-19:

- The source has `scripts/mermaid.mjs` and `scripts/render.mjs`, and the README's loud-failure claims are implemented in those scripts. Real renders with Edge succeeded.
- The Mermaid parser does not decode numeric entities such as `#91;`: a label containing `#91;NEW#93;` rendered those characters literally. The mapper therefore uses literal `[NEW]`, `[MOD]`, and `[DEL]` inside quoted labels, and quotes, pipes, and control characters are sanitized.
- The parser drops `classDef` color properties so themes own color. A renderer-owned color is decorative: it is not tied to a status. Status lives in badge text and line style, which survive light, dark, and color-blind views.
- `--transparent` removes the background, not the theme's ink. A light `paper` render kept a dark title that disappears on a dark background. Transparent is therefore not the default and the skill warns against it.
- Layout can crowd labels when several edges leave one node. The axios run below drew three edges from `lib/core`; their labels sit close together. The Mermaid text stays valid and GitHub's own Mermaid renderer is a fallback.
- The claim that exit `0` guarantees a clean render was not fuzzed. The prototype verifies the artifacts it can measure: exit codes, exact output bytes, and real PNGs in the test suite.

## Accepted decisions

1. **The graph is extracted, not inferred.** A diff is a delta, not an architecture. The tool reads full base and head trees, extracts static imports with pure language adapters, and cites file and line for every edge. No AI model runs in the default path, so PR text cannot steer the graph and repeated runs are reproducible.
2. **The evidence contract mirrors `statechart`.** One validated `result.json` is the source of truth, and `chart.mmd` is mapped only from it. The mapper throws if an edge endpoint is missing; it never invents an edge. Output goes to a new or empty folder, and exit codes separate success (`0`) from configuration, git, or render errors (`2`). The same boundary rule applies: validate before writing.
3. **The change domain is a discriminated union.** Encode the domain in the type: an added component holds head files only, a removed component base files only, and a modified component holds added, removed, and changed files. A changed edge always holds the sites that prove it. `validateResult` checks these invariants before the JSON reaches disk.
4. **Line shifts are not architecture changes.** An edge comparison uses file and specifier keys. Moving an unchanged import down a file does not mark the edge modified; adding or removing an import site does.
5. **Component boundaries are directory prefixes.** `--depth` (default `2`) gives the first directory segments of a supported file. This is deterministic and explainable. Semantic boundaries and layer names can be added later without changing the extractor contract.
6. **JavaScript/TypeScript and Python first.** Relative JS/TS imports resolve across extensions and index files; Python relative and repo-root imports resolve to modules and packages. Bare, aliased, and external imports are counted in diagnostics and not drawn. Unsupported language files are counted, not guessed.
7. **The PNG renderer is optional.** `chart.mmd` works in GitHub's native Mermaid fence with no browser or PNG. `--render-visual DIR` adds `chart.html` and `chart.png` through the external skill. Missing renderers and refused Mermaid statements fail with exit `2`; the core files remain for diagnosis.
8. **Static parsing only.** The tool reads git blobs and never checks out, executes, installs, or evaluates revision content. PR content is untrusted input.

## Evidence from the real runs

Run on 2026-12-19 with Node 26, `render-visual` skill branch `ba971a5`, and Chrome through Edge.

- **This repo, `03c71d1^..03c71d1` at depth 2:** 107 parsed files on each side, one modified component (`skills/statechart`), no changed edges, 428 external imports ignored, `.cs` x8 and `.java` x2 unsupported. The PNG rendered with `--theme paper --transparent`; it exposed the dark title on a transparent ground.
- **axios, `530adb0^..530adb0` at depth 2:** 286 and 287 parsed files, 3 modified components (`lib/core`, `tests/browser`, `tests/unit`), 3 context nodes (`lib`, `lib/adapters`, `lib/defaults`), and 3 modified edges from `lib/core` to `lib`, `lib/adapters`, and `lib/defaults`. Diagnostics counted 12 unresolved relative imports, 962 external imports, and 16 `.vue` files. The `paper` PNG rendered; it showed label crowding with three edges from one node, and test files appearing as components.
- **Determinism:** two runs on the axios range in separate folders produced byte-identical `result.json`, `chart.mmd`, `report.md`, and `manifest.json`; the CLI integration test requires the same on a temporary repo. The live renderer test checks that a real PNG is produced.

## Gaps and next steps

- Aliased TypeScript paths (`tsconfig.json` `paths`) and workspace package names are not resolved yet. They show up in the external count.
- Test files are parsed like source. A path filter is not implemented; raise `--depth` or read the report with that in mind.
- Extraction is a lexer plus statement parser, not a full compiler AST. The tests cover comments, strings, templates, regex literals, Python triple-quoted strings, and multiline imports; exotic syntax can still be misread.
- Only imports become edges. Runtime calls, HTTP, queues, and protocols need a separate extractor with its own evidence.
- The PNG layout is owned by `render-visual`. Crowding is a reason to use native Mermaid or a smaller depth, not to hand-edit edges.
- One repeated background render in this session stalled inside `render.mjs` after writing `chart.html`, and was terminated. Foreground renders and the live test succeeded. Keep the PNG path optional and keep native Mermaid as the path with no browser.

## Reproduce

```sh
cd skills/architecture-diff/scripts
npm test
```

`test/cli.test.ts` creates temporary git repositories, checks determinism and error paths, and runs the live renderer when `RENDER_VISUAL_SKILL` points at an installed `render-visual` skill directory.
