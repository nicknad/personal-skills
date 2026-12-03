# Prototype index — decision material for the statechart takeover

Thin, end-to-end, measured prototypes for the four proposed versions of
`pstack/skills/statechart`, plus the baseline they are measured against.
No production rewrite was started; every product choice below is
reserved for the operator (`decisions-for-operator.md`).

| Document | What it is |
| --- | --- |
| `../journal.md` | dated work log: what was observed, in order |
| `baseline-report.md` | exact commands + observed results for the pristine upstream suite in the reference environment |
| `capability-matrix.md` | inputs/outputs/guarantees/trust boundary/toolchain/failure modes per version, and what each does **not** claim |
| `measurements.md` | the measurement table: image sizes, suite parity, chart fidelity, test yield, mutation score, translation losses |
| `decisions-for-operator.md` | the choices reserved for you, each with measured consequences |
| `implementation-plan.md` | file-level plan per chosen direction |

| Prototype | One-line result |
| --- | --- |
| `v1-docker/` | upstream suite passes **unchanged** inside the image, offline: 524 tests, 0 fail, live-TLC corpus parity byte-for-byte |
| `v2-chart-without-tlc/` | 20/33 corpus charts byte-identical without TLC; every remaining difference named; the TLC guarantee does not survive |
| `v3-coyote/` | advisor classifies three real codebases without building them; generated tests kill 3/3 injected mutants and stay clean on the correct target |
| `v4-spin/` | TLA+ input kept, Spin swapped in: verdicts agree with TLC on DieHard; translation losses measured and named |

| ADR | Decision |
| --- | --- |
| `adr/0001-shared-core-adapters.md` | one shared core with engine adapters, not four forks |
| `adr/0002-docker-image-strategy.md` | per-version images, digest-pinned; JDK not JRE for V1 (measured why) |
| `adr/0003-v2-chart-without-tlc.md` | V2 only as an explicitly unverified preview mode |
| `adr/0004-v3-advisor-generator.md` | advisor and generator shipped as one pipeline, classification gates generation |
| `adr/0005-v4-spin-readings.md` | reading (a) measured; reading (b) is a different product — operator's call |
