# Capability matrix — the original skill and the four proposed versions

Rows are facts read from code and measured in this session, not claims.
"Does not claim" is as important as what each version does claim.

## The original (pristine commit 398a438)

| | Original TLA+ product |
| --- | --- |
| Inputs | `SPEC.tla` + TLC `.cfg` (INVARIANT/PROPERTY/CONSTRAINT/ACTION_CONSTRAINT/CONSTANT/VIEW/SYMMETRY/...), optional `--view FILE` (plain-English projection module) |
| Outputs | `chart.mmd` (Mermaid stateDiagram of the **explored** state graph, view-projected), `report.md` (rules broken/hold/not-checked + numbered shortest bug paths), `tlc.out`, `tlc-RULE.out` (off-chart bug traces) |
| Guarantees | Every rule verdict comes from pinned TLC 1.7.4 (sha256-pinned jar, temurin-25 via mise); chart is the graph TLC explored (≤500 states, else bug-paths-only); per-rule verdicts isolated by reruns; "not checked" honestly reported at the 100k-state rerun cap |
| Trust boundary | TLC/SANY are trusted upstream checkers; the view is untrusted (validated, soundness rules enforced); no claim past the config as written |
| Toolchain | Node 22+, Java (temurin-25) + tla2tools 1.7.4 installed by mise on first run (network) or `TLA2TOOLS`+`JAVA` env |
| Failure modes | missing Java → mise install (network); >500 states → no full chart; >100k in reruns → "Rules not checked"; TLC/parse errors → exit 2 with the tool's message; exit classes: 0 holds / 1 a rule breaks / 2 error / 130,143 signals |
| Does not claim | unbounded models are checked; the chart is the *whole* system; anything about real code (the hand-off step replays paths by hand) |

Lean mode (same tree): `.lean` + theorem → `lemmas.mmd`, `proof.mmd`, `report.md`, `facts.json`; exit 0 closed proof / 1 audit finding / 2 invalid input; pinned Lean v4.34.1.

## Version 1 — the original skill in a container

| | V1 |
| --- | --- |
| Inputs / Outputs / Guarantees | identical to the original: same code, byte-for-byte, pinned from 398a438 |
| Trust boundary | moves from "mise + network at first run" to **image digests**: node:22-slim + temurin + tla2tools.jar are pinned by digest/checksum; nothing installs at runtime |
| Toolchain | Docker image (measured: 620 MB with JRE, 716 MB with JDK + procps — see measurements) |
| Failure modes | host lacks Docker; bind-mounted Windows trees poison line endings (measured: `env: node\r`); slim images lack `ps` (measured: 3 signal-test failures); JRE-only images cannot run the fuzz oracle's `java ConfigOracle.java` (measured) |
| Does not claim | Coyote, Spin, or Lean (the suite's lean live tests still skip); anything beyond the original product |

Measured parity: the upstream suite runs **unchanged** inside the image; with
`TLA2TOOLS` baked in, the live-TLC corpus tests execute inside the container
and reproduce the committed golden charts (see baseline-report.md for the
final numbers).

## Version 2 — chart creation without TLC

| | V2 |
| --- | --- |
| Definition of "creation" (from code) | the chart is the **explored state graph** TLC dumped, projected through the view; static structure is never drawn; bug paths are computed from that graph + marks |
| Inputs | same `.tla`/`.cfg`/view as the original |
| Outputs | `chart.mmd` byte-compatible with the original pipeline (same `compile()`), plus an honest report delta (TLC-verbatim fields are not faked) |
| Guarantees | **none of the original's**: verdicts come from a ~1,400-line bespoke evaluator, not pinned TLC. Output is "unchecked projection", not verified evidence |
| Toolchain | Node only. No Java, no TLC, no mise, no network |
| Measured fidelity | 33 corpus cases: 20/33 charts byte-identical (14 also with byte-identical reports); 9 diffs with named causes (5 liveness-lasso cases, 2 ACTION_CONSTRAINT drawing nuances, 2 tie-breaks); 4 unsupported (record-set/function/CHOOSE cliff ×2, TLC error-driven partial draw, one operator) |
| Failure modes | any TLA+ feature beyond the fragment → named `unsupported`, never a silent guess |
| Does not claim | liveness/fairness checks; TLC's error semantics; the TLC trust boundary. **The explored graph does survive without TLC for the fragment — the guarantee does not.** |

## Version 3 — Coyote advisor + generator (two products)

| | V3a: testability advisor | V3b: test generator |
| --- | --- | --- |
| Inputs | any C# source tree (syntax-only, no build needed) | a seam descriptor (target type, doubles, workers, properties) |
| Outputs | per-type classification (coyote-ready / needs-seam / not-testable-as-is) with per-seam evidence | a complete `[Test]` class (compiles as-is, no hand edits) |
| Guarantees | the classification is a *claim about controllability*, verified where possible: the fixture's "ready" types are exactly the ones the Coyote runs prove | systematic testing within the iteration budget, **not** exhaustiveness |
| Measured | on a 21-type hand-labeled sample (fixture + Nito.AsyncEx + Foundatio): ready-class precision/recall 16/16 each — with the caveat that labels and advisor read the same surface properties; real disagreements found: thread-based types misfiled needs-seam, records/interfaces/builders unclassified-as-needs-seam, test files not filtered | generated tests, run under Coyote 1.7.11: known-bug fixture caught; mutant kill rate in measurements.md; clean target must stay clean (false-positive check) |
| Toolchain | .NET SDK + Roslyn (syntax-only) | .NET SDK + coyote CLI (`rewrite` + `test`) |
| Failure modes | classification is advisory; the seam extraction itself stays human work | assertions encode the doubles' properties; a wrong double makes a passing test meaningless |
| Does not claim | that "needs-seam" code is untestable after refactoring; coverage of thread-creation types; that a clean 100-iteration run proves absence of bugs |

## Version 4 — Spin instead of TLC (reading a: TLA+ input kept)

| | V4 (reading a) |
| --- | --- |
| Inputs | same `.tla`/`.cfg`; translated to Promela automatically (fragment) |
| Outputs | Spin verdicts per invariant (LTL safety claims), replayable trails, pan statistics |
| Guarantees | exhaustive over the *translated, bounded* model; **fidelity to the TLA+ spec is the new trust boundary** |
| Measured verdict agreement | DieHard: TypeOK holds in both; NotSolved breaks in both; both counterexamples end at `big=4, small=3` |
| Measured translation losses | successor-state vs sequential assignment (needs snapshots; backward primed refs refused); no conditional expressions (IF→if-fi); statement-level state granularity (714 states naive → 336 with atomic → 144 with hidden; TLC's own count is 16, claim-product counts can never match numerically); DFS trail 56 steps vs TLC's shortest 6; `pan -d` dumps the FSM but **no per-state variable values**, so the original chart cannot be rebuilt from Spin evidence without new machinery |
| Toolchain | Docker image with pinned Spin 6.5.2 + gcc (402 MB measured) |
| Failure modes | any fragment-external TLA+ feature → named refusal; unbounded naturals → byte truncation the translator must bound |
| Does not claim | the chart/report product of the original (no state-value dump); shortest counterexamples without extra machinery; anything about Promela-native input (that is reading b — a different product, sketched by the handoff's `verify --engine spin`) |
