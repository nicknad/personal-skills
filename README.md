# Personal skills

A versioned home for the agent skills I use in OpenCode. The repo is the source of truth. The live install is a path in `~/.config/opencode/config.json`, not a copy.

## Layout

```
skills/
  hitl-mode/                       human-in-the-loop pairing
  statechart/                      TLA+, Lean 4, Coyote, and Spin evidence
  create-verification-skill/       drive the app like a user
  create-formal-verification-skill/ prove a property tests cannot reach
  maintain-verification-skill/     keep the feature map honest
  maintain-formal-verification-skill/ keep the proof about the current code
```

## OpenCode

Register the repo once in `~/.config/opencode/config.json`:

```jsonc
{
  "skills": ["C:/Users/<you>/repos/personal-skills/skills"]
}
```

OpenCode reloads config live. Every skill here sets `disable-model-invocation: true`, so it stays out of the automatic list. Load one explicitly with `@statechart`, `@hitl-mode`, or `@create-verification-skill`.

## Statechart

`skills/statechart/` is the production skill. `skills/statechart/prototypes/` is the research trail: the four measured versions, the baseline report, the capability matrix, and the decisions still reserved for the operator. Prototypes are evidence. They are never loaded by an agent.

## Provenance

The statechart and verification skills are derived from [pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, MIT licensed. The original copyright and permission notice is in [LICENSE](LICENSE).

`hitl-mode` is local work.

## Adding a skill

1. Copy the skill directory into `skills/`.
2. Keep `scripts/` and `references/` beside `SKILL.md`.
3. Set `disable-model-invocation: true` unless the skill should auto-fire.
4. Replace Cursor paths such as `.cursor/skills/` with `.opencode/skills/`.
5. Commit.
