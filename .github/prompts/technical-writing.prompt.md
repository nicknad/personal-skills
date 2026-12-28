---
name: technical-writing
description: Draft, rewrite, or review documentation, RFCs, READMEs, PR text, or commit messages with the repository writing standards.
argument-hint: "[file, draft, or writing task]"
agent: agent
---

Use the repository's canonical writing skills. Read the relevant files before editing or replying:

- [`technical-writing`](../../skills/technical-writing/SKILL.md) for document mode, sentence rules, structure, and PR prose.
- [`unslop`](../../skills/unslop/SKILL.md) to remove AI tells from every sentence.
- [`ubiquitous-language`](../../skills/ubiquitous-language/SKILL.md) when the task edits a glossary or ADR, or when domain terms need sharpening.

Identify the document mode first: tutorial, how-to, reference, or explanation. Keep one mode per document. Match the existing repository voice and preserve facts, links, code symbols, and technical claims. Do not invent measurements, version numbers, or references. If needed source material is missing, mark the affected claim as unverified or ask for the missing input.

If the user asks for a review, report concrete issues with file and line references. If the user asks for a rewrite, change only the requested text unless broader edits are explicitly requested.

## Output

- Revised text or targeted edits.
- A short list of substantive changes, linked to the rule or mode that required each one.
- Unverified claims or missing source material, if any.
