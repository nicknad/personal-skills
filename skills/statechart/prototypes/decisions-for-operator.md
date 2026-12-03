# Decisions reserved for the operator

Everything below is a product or preference choice. Each has the measured
consequences attached; none is decided by this session.

## 1. Which versions ship

- V1 (original in Docker): proven — upstream suite passes unchanged
  offline with real TLC baked in (0 failures, exit 0).
- V2 (chart without TLC): works for a measured fragment (20/33
  byte-identical) but **loses the guarantee**; ships only as an
  explicitly unverified preview mode, or not at all.
- V3 (Coyote advisor/generator): both halves work end-to-end on the
  fixture + two real repos (classification validated by execution; 3/3
  mutants killed; no false positives on the clean target).
- V4 (Spin): reading (a) measured (verdict agreement + named translation
  losses); reading (b) already sketched by the handoff and is a smaller,
  different product.
- Consequence of shipping none: the handoff's `verify`/`replay` CLI is
  already on disk (uncommitted); deciding "no versions" still requires
  choosing to revert or land it, since it changes SKILL.md's contract.

## 2. Does TLA+/Lean stay

- Lean live tests skip everywhere in this session's containers (no Lean
  toolchain was installed); nothing measured touches the Lean product.
- Dropping TLA+ removes the only engine the corpus and chart mechanics
  were built around; the four prototypes all inherit its contract.

## 3. V3 shape: advisor only, generator only, or both

- Advisor only: safest claim, smallest surface; nobody runs generated
  code without review.
- Generator only: the measured trap (unrewritten-assembly false bugs,
  doubles-as-trust-boundary) becomes user-facing risk.
- Both (ADR 0004): advisor JSON is the generator input; classification
  gates generation. This is what the prototype demonstrates.

## 4. V4 reading: TLA+ input with Spin, Promela-native, or both

- (a): translator is a permanent trust boundary; chart product degrades
  to bug-path-from-trail.
- (b): no translation risk; abandons the TLA+ corpus/views; roughly the
  handoff's existing Spin adapter.
- Both: two backends for different users, two maintenance loads.

## 5. Acceptable image size / runtime budget

- V1 is 716 MB (JDK; the 620 MB JRE variant fails the upstream fuzz
  oracle). Spin image is 402 MB. A fat all-toolchains image would be
  ~1.8 GB. Cold builds are all under ~3 minutes; the parity suite is
  ~11 min.

## 6. UX defaults

- Should `verify --engine both` be default, or explicit per-engine?
  Should doctor install anything (today it only reports)?
  Should generated Coyote tests be written into the user's repo (today
  the handoff builds into scratch and never edits sources)?

## 7. How much to invest next

- Highest-leverage next measurements, in order: Stryker.NET on the
  fixture for a real mutation score; a second service repo for the
  advisor's labeled set; liveness lassos for V2's remaining 5 cases
  (≈ the evaluator's own size again); Spin-side exhaustive chart
  extraction via embedded C hooks for V4(a); syft+cosign SBOM and
  signing for all images.
