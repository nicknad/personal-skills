---
name: statechart-lean
description: "Audit a Lean 4 proof and draw its lemma dependency graph and proof tree as Mermaid, with trust classes, unproven paths, and tactic detail. Load after the statechart base skill. Use for Lean 4 proofs."
disable-model-invocation: false
---

# Statechart: Lean 4

Audits a Lean 4 proof and draws what it found. The CLI, evidence tree, exit codes, replay, and rendering rules are in the `statechart` base skill. `<skill dir>` below is that base skill's directory. Lean is its own mode, not a concurrency engine.

## Where it runs

Primary execution is the `statechart-lean:4.34.1` Docker image. It carries Node 24 and the pinned Lean v4.34.1 toolchain. Do not install Lean on the host for normal use.

Build the image once per machine, then run from the directory that holds the Lean file:

```powershell
docker build -f "<skill dir>\docker\lean.Dockerfile" -t statechart-lean:4.34.1 "<skill dir>\docker"
<skill dir>\docker\run.ps1 -Engine lean Foo.lean MyTheorem --out out-lean
```

On macOS or Linux, use `<skill dir>/docker/run.sh lean Foo.lean MyTheorem --out out-lean`. The runner mounts `<skill dir>` read-only at `/skill` and the current directory at `/work`. Pass paths relative to the current directory; a Windows path such as `C:\work\Foo.lean` does not exist inside the container.

## Run

Run against a `.lean` file pinned to Lean `v4.34.1`, or a standalone `.lean` file with no `lean-toolchain`:

```sh
<skill dir>/docker/run.ps1 -Engine lean FILE.lean THEOREM [--view FILE] [--tactics] [--out DIR]
```

- `THEOREM` takes a full declaration name or a unique dotted suffix in `FILE.lean`. Unsafe declarations and non-theorem definitions exit 2.
- Point `--out` at a scratch folder outside the repo so charts stay out of your checkout. Without `--out`, output goes to `<short-theorem>-proof` beside `FILE.lean`.
- `--view FILE` applies a plain-English view module to `lemmas.mmd` and `proof.mmd`.
- `--tactics` shows raw Lean tactic lines inside `proof.mmd` boxes.
- `--config` applies only to TLA+ specs and exits 2 on `.lean` inputs.
- The image sets `LEAN_SYSROOT` to the pinned `v4.34.1` toolchain. Host fallback checks `LEAN_SYSROOT`, then `lean` and `lake` on `PATH` from the package root, then a pinned `mise` `http:lean` install for `v4.34.1`. Every resolved binary must report `v4.34.1`. Any other pin or version exits 2.
- Runs on a Lake package call `lake setup-file` in place. `lake setup-file` writes the gitignored `.lake/` folder and may create `lake-manifest.json` when the package has none. Copy the Lake package into a temporary folder first so `.lake/` stays out of your checkout. Inside the container, that folder must be under the mounted `/work` directory.

## What one run writes

One run elaborates `FILE.lean` once and writes up to four files into `--out`:

- `lemmas.mmd` draws the theorem dependency `flowchart TD`, capped at 60 nodes. Each lemma leads with its docstring summary, clipped on word or clause boundaries, above its short name, and the legend notes `Arrows mean uses`. Solid edges cross compiler auxiliaries only. Dotted `via def` edges cross user definitions, opaques, or inductives. Thick edges trace shortest unproven paths.
- `proof.mmd` draws the proof tree `flowchart TD` when the theorem has tactic steps, capped at 40 blocks. Boxes omit type and binder preambles and strip repeated parent prefixes like `mp.` from nested splits. They translate the standard Lean case tags `mp`, `mpr`, `inl`, `inr`, `zero`, `succ`, `nil`, `cons`, `true`, and `false` into plain English. Without `--tactics`, boxes omit raw tactic scripts and show claims, new local assumptions, invoked lemmas, and outcomes: `Proven`, `Unproven gap (sorry)`, `Failing step`, `Open goal`, or `Depends on unproven gap`.
- `report.md` lists the audit verdict, shortest unproven paths, full axiom list, untruncated hypotheses, goals, and tactic scripts per block, lemma statements, and Lean diagnostics scoped to the target theorem.
- `facts.json` stores `format: 1` JSON from `scripts/lean/Extract.lean`.

## Write a view

Put plain-English titles, claim summaries, group names, and branch descriptions in a `--view FILE` module:

- `title` is a string or `{ lemmas?: string, proof?: string }`.
- `lemma(info)` returns a plain-English string, `{ label, group?, hide? }`, `null` to hide a clean supporting lemma, or `undefined`.
- `group(info)` returns a plain-English subgraph title to replace raw module names, `null`, or `undefined`.
- `branch(info)` returns a plain-English string or `{ label, detail? }` for a proof-tree node. `info` carries stable `id` values like `"root"` and `"root.0"`, plus `goal`, `newHyps`, `tactics`, `lemmas`, `status`, `caseTag`, `rawCaseTag`, `depth`, `isRoot`, `isLeaf`, and `times`. When `times > 1` folds branches with different goals, `info.goal` is `""` and `info.newHyps` is empty.
- `caseLabel(tag, info)` returns a plain-English edge label for a split branch, or `undefined`.

The compiler enforces three soundness rules:

- A view can never hide the target theorem, any node with `sorry` or a failing step, any custom axiom, any native computation node, or any lemma that depends on an unproven gap or axiom. If a view tries to hide one, the command exits 2.
- A view can never change trust classes or turn an unproven branch green. Status classes, red or amber shapes, thick edges, and trust badges always come from Lean facts.
- When a view hides a clean supporting lemma, the compiler bridges transitive dependency edges across it, preserves all axioms so `checkAxioms` still agrees with `Lean.collectAxioms`, and records the hidden count in the chart legend and `report.md`.

## Exit codes and trust boundary

- Exit `0` means a closed proof that uses at most `propext`, `Classical.choice`, and `Quot.sound`.
- Exit `1` means an audit finding: `sorry`, a failing step in the target theorem, an open goal, unchecked native code such as `native_decide` or `Lean.ofReduceBool`, or a custom axiom.
- Exit `2` means invalid arguments, a bad `--view` export or soundness violation, an unsupported Lean pin, a `module`-header file, a missing or ambiguous theorem, or a `checkAxioms` or `checkTree` invariant failure.
- Exit `130` or `143` means `SIGINT` or `SIGTERM` stopped the run, killed the worker process group, and wrote nothing.

Tactic extraction elaborates package code, so Lean charts explain proofs and do not replace a standalone build or axiom verification gate.

## Show the chart

Lead with the plain-English lemma chart `lemmas.mmd` and include `proof.mmd` as an optional drill-down, as `mermaid` code blocks. Render with Pele when the operator asks for an image or a chart is too large to read as text, per the base skill's `references/render.md`.

## Hand off

Give the operator each chart, its Mermaid text, and the command to regenerate the files into a new `--out` folder. List each unproven path and the exit verdict from `report.md`, and note any supporting lemmas hidden by `--view`.

## References

- `../statechart/references/evidence.md`
- `../statechart/references/engines.md`
- `../statechart/references/render.md`
- `../statechart/docker/README.md`
