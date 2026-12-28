# GitHub Copilot configuration

This directory makes the repository's canonical Agent Skills and engineering workflows available to GitHub Copilot. The repository remains the source of truth: canonical skills live in [`skills/`](../skills), and OpenCode remains supported.

## Layout

```text
.github/
├── copilot-instructions.md     Repo-wide engineering and validation rules
├── prompts/                    Manually invoked workflows
├── agents/                     Specialist roles with tool restrictions
├── skills/                     Thin discovery entries pointing to canonical skills
├── SKILL-MAP.md                Skill-to-Copilot mapping
├── COMPATIBILITY.md            OpenCode differences and surface limitations
└── VALIDATION.md               Checks performed and current limitations
```

## How to use it

- **Instructions:** `.github/copilot-instructions.md` is loaded automatically by Copilot surfaces that support repository instructions. It covers principles, verification, tests, security, and scope discipline without duplicating skill procedures.
- **Skills:** Copilot discovers `.github/skills/<name>/SKILL.md`. Each entry copies the skill metadata and points to `skills/<name>/SKILL.md`. Read or invoke the canonical skill for the full procedure. Use `/skill-name` in supported chat surfaces or ask by skill name. Some skills require manual invocation because their frontmatter sets `disable-model-invocation: true`.
- **Prompts:** `.github/prompts/*.prompt.md` are manual workflows: `architecture-review`, `bug-investigation`, `ci-troubleshoot`, `statechart-formalize`, `technical-writing`, and `benchmark-evaluation`. They delegate to canonical skills and define only the invocation contract and output shape. Prompt files are supported in IDEs, not on GitHub.com or Copilot CLI; see `COMPATIBILITY.md` for the VS Code Local harness deprecation notice.
- **Agents:** `.github/agents/*.agent.md` define five specialist roles: Architect, Security Reviewer, Test Engineer, Performance Analyst, and Formal Methods Specialist. Select them from the agent picker in supported Copilot surfaces. Read-only roles declare only `read` and `search`; roles that must run tools or edit verification/test files declare those tools explicitly.
- **Mapping:** `SKILL-MAP.md` lists every canonical skill and its Copilot integration.

## Maintenance

- Add a canonical skill under `skills/<name>/SKILL.md`, then add a thin matching entry at `.github/skills/<name>/SKILL.md`. Do not create a second implementation.
- Add a prompt only for a workflow users invoke manually. Add an agent only for a distinct role with its own tool permissions and output contract.
- Update canonical skills, not wrappers or prompts, when a methodology changes. Keep wrapper metadata aligned with the canonical frontmatter.
- Run the checks listed in `VALIDATION.md` after changing this directory or the skills.

See [`COMPATIBILITY.md`](COMPATIBILITY.md) for OpenCode-specific features that require adaptation and [`VALIDATION.md`](VALIDATION.md) for the current validation report.
