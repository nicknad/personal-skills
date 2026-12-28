# Validation report

Date: 2026-12-27

## Checks performed

| Check | Result |
|---|---|
| Canonical skill inventory | 40 canonical skills in `skills/*/SKILL.md`, all 40 matched to a thin entry in `.github/skills/*/SKILL.md`; no missing, extra, or duplicated wrapper. |
| Wrapper metadata | `name`, `description`, and `disable-model-invocation` match the canonical skill frontmatter; `name` matches each directory; descriptions are within the 1024-character Agent Skills limit. |
| Prompt files | 6 `.prompt.md` files in `.github/prompts/`; each has valid frontmatter with `name`, `description`, `argument-hint`, and a supported `agent` value (`ask` or `agent`); body is non-empty. |
| Custom agents | 5 `.agent.md` files in `.github/agents/`; each has `name`, `description`, and `tools` using documented Copilot aliases only (`read`, `search`, `edit`, `execute`). Read-only agents declare only `read` and `search`. |
| Relative links and paths | Markdown links in `.github/*.md`, prompts, agents, and skill entries resolve to existing files under the repository root. |
| Skill mapping | `SKILL-MAP.md` covers all 40 canonical skills with no unknown entries. |
| Line endings and files | All new files under `.github/` are non-empty and use LF line endings, matching `.gitattributes`. |
| OpenCode-specific tools in generated files | Generated prompts and agents do not reference OpenCode-only tools as available. `copilot-instructions.md` explicitly tells Copilot not to assume OpenCode `@` syntax, subagents, or question tools exist. |
| Existing files | No canonical `SKILL.md`, script, reference, or example was edited. Pre-existing uncommitted changes in the working tree were left in place. |
| Language analyzer | `node language/analyze.mjs --check` exits 1 with one pre-existing hard-rule violation in `principle-laziness-protocol` (heading case for `Simple Design`). No `.github/` file is scanned by this checker and no canonical skill was changed. The command regenerated `language/language-data.json`, including its timestamp, as a normal side effect of the script. |
| Lifecycle test | `node --test language/build-lifecycle.test.mjs`: 8 passed, 0 failed. |
| Architecture diff tests | `cd skills/architecture-diff/scripts && npm test`: 35 passed, 0 failed, 1 skipped (live `render-visual` test requires `RENDER_VISUAL_SKILL`). |
| Statechart script tests | Full suite not completed. The `fast-check` devDependency is not installed in `skills/statechart/scripts`; the suite also includes live Docker/host toolchain tests and long signal tests. No statechart code was changed by this work. |
| Copilot runtime discovery | Not run. Verifying UI discovery and invocation requires a GitHub Copilot account and a supported IDE, CLI, cloud agent, or code-review session. |

## Format references checked

The generated files follow the documented formats from:

- GitHub Docs, "Adding repository custom instructions for GitHub Copilot"
- GitHub Docs, "Prompt files for GitHub Copilot"
- GitHub Docs, "Custom agents configuration" and "Creating custom agents for Copilot cloud agent"
- GitHub Docs, "Agent skills" and "Adding agent skills for GitHub Copilot"
- GitHub Docs, "Adding agent skills for GitHub Copilot CLI"
- GitHub Docs, "Copilot customization cheat sheet"
- VS Code Docs, "Use prompt files in VS Code", "Custom agents in VS Code", "Custom agent file reference", "Use Agent Skills in VS Code", and "Agent Skills reference"
- Agent Skills specification at `agentskills.io/specification`

## Re-run commands

```sh
node language/analyze.mjs --check
node --test language/build-lifecycle.test.mjs
cd skills/architecture-diff/scripts && npm test
cd skills/statechart/scripts && npm test
```

The frontmatter and link checks used an ad hoc Node validation script for this report. It parsed every `.github/prompts/*.prompt.md`, `.github/agents/*.agent.md`, and `.github/skills/*/SKILL.md`, confirmed allowed frontmatter keys and tool aliases, verified metadata parity with canonical skills, and resolved relative Markdown links.

## Outstanding limitations

- Prompt files are supported in VS Code, Visual Studio, and preview in JetBrains IDEs and Xcode, but not on GitHub.com or Copilot CLI. Current VS Code documentation says prompt files run only in the deprecated Local harness and recommends Agent Skills for new reusable workflows. The prompts here delegate to canonical skills so the methodology remains usable after prompt-file support changes.
- `disable-model-invocation` is documented for VS Code Copilot skills. GitHub.com and Copilot CLI skill documentation does not list the field, so automatic selection behavior may differ on those surfaces.
- Compatibility entries add one read step to reach the canonical `SKILL.md`. Relative resources resolve from `skills/<name>/`, as stated in each entry.
- Copilot surfaces differ in subagent support, session-history access, question UI, image generation, and available toolchains. Wrappers document these differences for the affected skills.
- Docker, Lean, TLA+, Spin, .NET, Coyote, PerfView, Pele, and `render-visual` remain external environment dependencies of their respective skills; this configuration does not install or emulate them.
- No live Copilot IDE or GitHub.com session was available to verify skill discovery, prompt execution, or agent selection end to end.
