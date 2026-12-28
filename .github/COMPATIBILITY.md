# OpenCode compatibility notes

This file lists OpenCode-specific behavior in the canonical skills and how the Copilot layer handles it. The canonical skills remain unchanged for OpenCode. Where an adaptation is needed, the matching `.github/skills/<name>/SKILL.md` compatibility entry adds a short runtime note.

## Discovery and invocation

| OpenCode feature | Copilot behavior | Adaptation |
|---|---|---|
| `skills` path registered in `~/.config/opencode/opencode.json` | Copilot project skills are discovered from `.github/skills/`, `.claude/skills/`, or `.agents/skills/`; personal skills from `~/.copilot/skills/` or `~/.agents/skills/`. | The repo adds `.github/skills/<name>/SKILL.md` entries that point to `skills/<name>/SKILL.md`. The canonical layout stays in place for OpenCode. |
| Explicit `@skill-name` loading | Copilot IDEs and CLI use `/skill-name` slash commands or natural-language requests; the exact syntax varies by surface. | Prompts and agents reference skill names and canonical file paths directly. `.github/README.md` documents the syntax difference. `@`-style triggers remain in canonical descriptions for OpenCode. |
| `disable-model-invocation: true` | VS Code Copilot supports `disable-model-invocation` on skills. GitHub.com and Copilot CLI skill docs do not list the field; they may ignore it or auto-select skills from descriptions. | Wrapper frontmatter preserves the field. Prompts and agents read canonical `SKILL.md` files directly when deterministic invocation is required. |
| `disable-model-invocation: false` on statechart engines and default discovery on `ubiquitous-language` | Copilot may load these automatically from their descriptions. | No change. They remain auto-discoverable where supported. |
| `allowed-tools` pre-approval | Supported as an optional skill field, with warnings about pre-approving `shell` or `bash`. | Not added. Copilot asks for permission before running scripts unless the client's own settings allow it. |

## Tools and runtime features

| OpenCode feature | Copilot equivalent or status | Adaptation |
|---|---|---|
| `question` tool / `AskQuestion` | No portable tool alias in custom agent configuration. Some clients expose a question UI or tool, but its name is surface-specific. | Wrapper notes for `automate-me` tell Copilot to use the client's question UI when available and otherwise ask one concise question in chat. Generated prompts use ordinary chat requests. No OpenCode question tool is declared as a Copilot tool. |
| `explore` read-only subagent | Copilot has built-in and custom subagents, and custom agents can inspect files with read/search tools. There is no portable `explore` agent name or reasoning-level parameter. | Wrapper note for `how` uses available read-only search and read tools when no exploration subagent exists. The `Architect` agent is read-only. |
| Session-history mining | OpenCode stores workspace-scoped sessions locally. Copilot surfaces differ in history access; there is no portable skill API for mining them. | Wrapper note for `automate-me` says to report missing session access and continue from user-supplied evidence. |
| `.opencode/skills/` project-local paths | Copilot discovers project skills under `.github/skills/` (also `.claude/skills/` and `.agents/skills/`). | Wrappers for `create-verification-skill`, `maintain-verification-skill`, `create-formal-verification-skill`, `maintain-formal-verification-skill`, and `automate-me` note the `.github/skills/` location for Copilot projects. Canonical text still describes OpenCode paths. |
| Image-generation tool (`teach`) | Not a documented portable Copilot custom-agent tool alias. Some clients may provide an image tool. | Wrapper note for `teach` uses Mermaid or text diagrams when no image tool is available. |
| Subagent model selection and reasoning level | Custom agents can set `model` and `reasoning-effort` in VS Code Copilot, but model identifiers vary by client and account. | No model or reasoning level is pinned in generated agents. Agents inherit the client default so they remain portable. |
| OpenCode live config reload | Copilot discovers repository customizations from the workspace on session start or when refreshed, depending on the client. | No configuration file was added for discovery; no live-reload behavior is assumed. |

## External tools and renderers

| Feature | Status | Handling |
|---|---|---|
| `render-visual` skill used optionally by `architecture-diff` | External dependency from `imshaikot/render-visual-skill`; not bundled in this repository. | Wrapper note and architecture prompt use `chart.mmd` with native GitHub Mermaid rendering when the renderer is absent. |
| Pele renderer used by the `statechart` family | External rendering tool referenced by `skills/statechart/references/render.md`; not installed by this configuration. | Mermaid text remains the primary output. Image rendering is optional and operator-requested. |
| Docker images for TLA+, Spin, and Lean | Required by the primary execution paths; built from `skills/statechart/docker/`. | Not ported or installed by Copilot configuration. The formal methods agent and prompt check readiness with `doctor` and report missing Docker instead of claiming a run. |
| Windows host .NET SDK and Coyote CLI | Required for `statechart-coyote`; the skill explicitly forbids running it in Docker. | Not portable to Linux cloud sandboxes without a matching host toolchain. Agents report the blocker. |
| PerfView and BenchmarkDotNet on Windows | Required for `dotnet-perfview-bench-windows`. | Kept as a platform-specific skill and noted in the benchmark prompt and Performance Analyst agent. |

## Copilot surface limitations

| Copilot feature | Surface support | Consequence |
|---|---|---|
| Prompt files (`.github/prompts/*.prompt.md`) | Supported in VS Code, Visual Studio, and preview in JetBrains IDEs and Xcode; not available on GitHub.com or Copilot CLI. Recent VS Code documentation says prompt files run only in the deprecated Local harness, which is scheduled for removal in February 2027, and recommends skills for new reusable workflows. | Prompts are provided because they remain useful in supported IDEs today. The canonical skills remain the durable workflow source; prompts only delegate to them. |
| Custom agents (`.github/agents/*.agent.md`) | Supported in VS Code, Visual Studio, GitHub.com cloud agent, and Copilot CLI, with preview support in JetBrains, Eclipse, and Xcode. | Agents avoid client-specific model names and use documented tool aliases only. |
| Agent Skills (`.github/skills/`) | Supported in VS Code, Visual Studio, Copilot CLI, Copilot app, GitHub.com cloud agent and code review, with preview support in JetBrains. | Skills are the primary portable integration path. |
| Custom instructions (`.github/copilot-instructions.md`) | Supported across IDE chat, cloud agent, code review, and Copilot CLI. | Repo-wide expectations live here; detailed procedures stay in skills. |

## Design constraints preserved

- No canonical `SKILL.md`, script, reference, or example was edited or moved.
- No duplicate methodology was copied into prompts, agents, or compatibility entries.
- The OpenCode setup in the root `README.md` remains the source of truth for registering `skills/`.
- No new runtime dependency was added for Copilot. The existing Node, Docker, and host-tool requirements of individual skills are unchanged.
