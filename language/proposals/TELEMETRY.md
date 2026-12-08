# Measurement and telemetry skills proposal

**Status:** draft, hardened for review. Nothing here is in `labels.json`, `enrichment.json`, `relations.json`, `group-keywords.json`, `ticket-lifecycle.json`, the atlas, the flower, or the lifecycle page yet.

The machine-readable draft is `language/proposals/telemetry-skills.json`.

## Scope

The set is broader than telemetry. `telemetry-design` and `telemetry-quality` own the instrumentation. The other four skills cover the measurement chain: defining a metric, reading its distribution, comparing a control and a treatment, and turning the result into a decision artifact.

The set does not cover the whole data platform. It does not choose a storage engine, design a pipeline, review privacy or security, or replace a finance or legal definition. Those are scope boundaries, not hidden requirements.

## Recommendation

Do not add a seventh top-level circle. Add a **Measure** sub-cluster inside **Prove**.

Telemetry is evidence work. Its primary home is Prove because it establishes what happened and whether a change helped. Two skills sit on a boundary: `telemetry-design` on Build, where the events are emitted, and `dashboard-design` on Write, where the result becomes an artifact. The boundary is where the work happens. Prove is where the evidence is interpreted.

The current map has a real gap. `benchmark-checklist` vets a performance number, and `principle-explain-the-number` names the limiter. Neither defines a product metric, reads a distribution, analyzes an experiment, or checks telemetry quality. That gap is where these skills go.

## Proposed skills

| Skill | Status | Layer | Voice | Tone | Use case | Primary cluster | Also touches | Challenge |
|---|---|---|---|---|---|---|---|---|
| `telemetry-design` | core | measurement | imperative | procedural | code | Build | Prove | Events are emitted without a question, schema, unit, or cardinality budget |
| `metric-definition` | core | measurement | reference | reference | measure | Prove | Frame, Write | An average is reported without saying average of what, over which window, with which denominator |
| `distribution-reading` | core | measurement | checklist | diagnostic | measure | Prove | Frame, Write | A mean hides a skewed tail, a bimodal sample, or a tiny sample size |
| `experiment-analysis` | core | measurement | imperative | procedural | measure | Prove | Frame, Coordinate | A lift is called real without power, an interval, or practical significance |
| `telemetry-quality` | core | measurement | checklist | diagnostic | maintain | Prove | Build, Coordinate | Missing, duplicate, stale, or sampled events silently change the metric |
| `dashboard-design` | optional | writing | imperative | editorial | write | Write | Prove | A dashboard shows numbers without an owner, threshold, or decision |

`dashboard-design` is optional. The five measurement skills are the core.

If the corpus must stay small, fold `dashboard-design` into `technical-writing` and merge `distribution-reading` into `metric-definition`. Do not fold `telemetry-quality` into `maintain-verification-skill`. The first audits an event stream. The second audits a verification skill and its feature map.

## The chain

The skills are not a strict pipeline. They hand off in this order:

1. Frame: `metric-definition` names the metric. `telemetry-design` names the events that feed it.
2. Build: `telemetry-design` fixes the schema, units, dimensions, cardinality budget, and sampling. `telemetry-quality` checks the emitted data.
3. Verify: `distribution-reading` checks the shape. `experiment-analysis` compares control and treatment. `telemetry-quality` gates the result.
4. Done: `dashboard-design` turns the result into a chart, threshold, owner, and decision.

Proposed relation edges:

| Source | Target | Type | Label |
|---|---|---|---|
| `telemetry-design` | `metric-definition` | calls | defines the metric the event serves |
| `telemetry-design` | `telemetry-quality` | handoff | hands off the schema and sampling plan |
| `metric-definition` | `distribution-reading` | handoff | hands off the sample and window |
| `distribution-reading` | `experiment-analysis` | handoff | hands off the shape check |
| `experiment-analysis` | `dashboard-design` | handoff | hands off the result |
| `telemetry-quality` | `dashboard-design` | handoff | certifies the data before display |
| `dashboard-design` | `technical-writing` | reference | applies the writing standard |
| `benchmark-checklist` | `distribution-reading` | reference | reads the distribution |
| `principle-explain-the-number` | `metric-definition` | reference | names the decision and metric |

## Boundaries and overlaps

| Pair | Boundary |
|---|---|
| `telemetry-design` / `benchmark-checklist` | Design happens before a number exists. Benchmark vets a performance number after a run. |
| `metric-definition` / `principle-explain-the-number` | Definition names the metric, numerator, denominator, window, and unit. Explain-the-number names the limiter and the noise floor. |
| `distribution-reading` / `benchmark-checklist` | Benchmark question 5 handles reproducibility and median or range for performance runs. Distribution-reading handles the shape of any metric. |
| `experiment-analysis` / `benchmark-checklist` | Experiment analysis handles assignment, control, treatment, power, and intervals. Benchmark handles performance comparisons and limiters. |
| `telemetry-quality` / `maintain-verification-skill` | Telemetry quality audits an event stream. Maintain audits a verification skill and its feature map. |
| `dashboard-design` / `technical-writing` | Dashboard design owns the chart, threshold, owner, and decision. Technical writing owns the prose standard. |
| `dashboard-design` / `coordinate` | Dashboard design names the owner and decision. Coordinate runs the human checkpoint. |

## Why six and not fewer

Apply `principle-subtract-before-you-add`. The default is fewer skills, not more.

The case for five core skills is that each fires at a different moment and answers a different question. A single measurement skill would be loaded for design, definition, distribution, experiment, and quality, and most of it would be irrelevant at each trigger. The repo already accepts small, conditional skills in the principle family.

The case for fewer is also real. `distribution-reading` could be a section of `metric-definition`. `dashboard-design` could be a section of `technical-writing`. The draft keeps `distribution-reading` separate because reading a shape is a different check from defining a metric. It keeps `dashboard-design` optional.

Do not add a skill unless it has a distinct trigger, a distinct check, and a distinct failure it prevents. The proposed skills table is that test.

## Flower placement

Keep the six circles. Add a smaller dashed **Measure** bubble inside Prove.

- Move `benchmark-checklist` and `principle-explain-the-number` into Measure. They are already measurement skills.
- Keep the outer Prove ring for verification and model checking: the four create and maintain skills, `principle-verify-it-works`, `principle-test-behavior-not-implementation`, and the `statechart` family.
- Put `telemetry-design` on the Build to Prove boundary. Build emits the data. Prove interprets it.
- Put `dashboard-design` on the Write to Prove boundary.
- Put `metric-definition`, `distribution-reading`, `experiment-analysis`, and `telemetry-quality` inside Measure.

The current tooling does not support a sub-cluster. The atlas and the flower both group by `cluster`, and `group-keywords.json` has no sub-cluster field. Two implementation options:

1. Add a `subclusters` array to `group-keywords.json` and teach `build-circles.mjs` and `circles-template.html` to draw a nested dashed bubble. This matches the proposal but costs code and template work.
2. Use the existing `useCase: measure` as a filter or stage, as the map already does for `maintain`. This is smaller and follows `principle-subtract-before-you-add`.

Choose option 1 only if the nested bubble carries meaning that the `measure` use case cannot. Otherwise choose option 2.

New shared terms:

| Overlap | Shared terms |
|---|---|
| Build to Measure | event, dimension, unit, instrumentation |
| Frame to Measure | question, hypothesis, metric, decision |
| Measure to Prove/Verify | evidence, benchmark, limiter, distribution |
| Measure to Write | definition, dashboard, report, annotation |
| Measure to Coordinate | SLO, threshold, alert, decision |
| Measure to Maintain | freshness, drift, quality, stale |

## Lifecycle slots

The current ticket lifecycle stays at seven spine states. The proposed skills attach to existing states. They do not need new states.

| Lifecycle state | Proposed skills | What they add |
|---|---|---|
| Frame | `metric-definition`, `telemetry-design` | Define the decision, the metric, the numerator, the denominator, and the events before building |
| Build | `telemetry-design`, `telemetry-quality` | Emit the right events with the right dimensions, units, and cardinality budget. Check that they arrive. |
| Verify | `distribution-reading`, `experiment-analysis`, `telemetry-quality` | Read the shape, compare control and treatment, and check that the data is trustworthy |
| Done | `telemetry-quality`, `dashboard-design` | Monitor freshness, drift, and the alert that says the result still holds. Turn the result into a decision artifact. |

`dashboard-design` can also fire in Review when the review includes an operational artifact. Done is its primary slot because a dashboard is for operating the result, not for accepting the code.

This keeps the lifecycle shallow. Telemetry is cross-cutting but anchored at four points: Frame, Build, Verify, and Done.

## Language decisions

| Use | Avoid | Why |
|---|---|---|
| `mean` | `average` when you mean the arithmetic mean | Average is ambiguous |
| `median` or `p50` | `average` | The median resists a skewed tail |
| `percentile` with `p95`, `p99` | `95th %` | One form, one meaning |
| `rate` | `percentage` when the denominator matters | A rate carries its denominator |
| `metric` | `measurement` | A metric is the definition. A measurement is one value. |
| `event` | `log line` | An event is a structured fact. A log line is a transport. |
| `dimension` | `tag` | A dimension is the analytical axis. A tag is the storage label. |
| `freshness` | `staleness` | Freshness is the property. Stale is the state. |
| `cardinality` | `unique count` | Cardinality is the property. Unique count is one value. |

These terms belong in `LANGUAGE.md` under Canonical terms if the proposal is accepted. Do not leave them only in this file.

## Scope boundaries

- `telemetry-design` covers event schema, units, dimensions, cardinality, sampling, and the question each event serves. It does not choose a storage engine or own a pipeline.
- `metric-definition` covers numerator, denominator, window, unit, and aggregation. It does not replace a finance, legal, or contractual definition.
- `distribution-reading` covers shape, tails, outliers, variance, and sample size. It does not prove causation.
- `experiment-analysis` covers controlled comparisons with power, intervals, and practical significance. It does not turn observational data into a causal claim.
- `telemetry-quality` covers completeness, freshness, uniqueness, representativeness, and drift. It does not replace privacy or security review.
- `dashboard-design` covers the decision artifact: chart, threshold, owner, annotation, and action. It does not own the visual design system.

Privacy, PII, consent, and cost are checkpoints inside `telemetry-design`, not separate skills. Assignment, randomization, interference, and multiple comparisons are checkpoints inside `experiment-analysis`.

## Decisions needed

1. Keep five core skills or all six?
2. Add a sub-cluster bubble or use the existing `measure` use case?
3. Is `dashboard-design` a Write skill, a Coordinate skill, or a section of `technical-writing`?
4. Do `benchmark-checklist` and `principle-explain-the-number` move into Measure?
5. Rename the file to match the scope, or keep the `TELEMETRY.md` filename?

## If accepted

1. Decide the scope: five core skills or five plus `dashboard-design`.
2. Write the `SKILL.md` files. Metadata alone is not a skill.
3. Split each object in `telemetry-skills.json` into a `labels.json` entry and an `enrichment.json` entry. Use valid label voices. Keep tone in enrichment. Add the skills and both metadata files in the same change. The audit requires a one-to-one match between `skills/*/SKILL.md` and `labels.json`.
4. Curate the group keywords and overlaps, or add explicit sub-cluster support to the circle builder.
5. Add the relation edges.
6. Add the lifecycle slots.
7. Run `node language/analyze.mjs --check` and fix every hard-rule violation.
8. Rebuild `skill-map.html`, `group-circles.html`, and `ticket-lifecycle.html`.
9. Update `README.md`, `AUDIT.md`, `LANGUAGE.md`, and the hard-coded counts in the templates.
10. Re-read the generated conclusions. The map's narrative changes when Prove grows.

The audit reads only `skills/*/SKILL.md`, not this proposal. The draft can stay in `language/proposals/` without affecting the current counts.

The draft is deliberately outside the live data so the current map stays stable while you review it.
