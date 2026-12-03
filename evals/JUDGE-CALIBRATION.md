# Judge calibration protocol

Read this before quoting any judge number. The golden-set harness
(`run.mjs`) has two tracks:

- the **deterministic track** — mechanical contract assertions, the
  only blocking gate, unchanged by anything in this document;
- the **judge track** — an LLM judge whose numbers exist only under
  the discipline below.

## 1. The standing rule

No judge is wired into the harness's pass/fail, and no judge score is
published, quoted, or compared until a calibration card produced by
`calibrate.mjs` says **CALIBRATED** for the exact judge configuration
that produced the score. A judge number without a current card is
labelled **UNCALIBRATED** wherever it appears and is not a
measurement. Calibration does not promote the judge to a gate: even
calibrated, judge numbers are report-only, and the deterministic
track remains the only thing that can fail a run.

## 2. The labelled set

- 100–200 items. Below 100, sampling noise is wider than the effects
  anyone would quote the judge for; the instrument refuses to
  calibrate an undersized set.
- Items are outputs produced from golden-set inputs, and known
  failures are included **on purpose** — a set of easy passes
  calibrates nothing (see §5 on the judge that passes everything).
- EN and ES items are labelled and reported as separate slices; a
  judge can be calibrated in one language and worthless in the other.
- Format: one JSON object per line —
  `{"id", "prompt", "output", "human": "pass"|"fail"}` — see
  `labels.example.jsonl` for the shape (synthetic examples only).
- The set is a versioned artefact of the harness. Changing its
  composition invalidates every card issued against it (§8).

## 3. Labelling discipline

- Two people label independently, each using **the same rubric text
  the judge will see**. If the labelers need private context the
  judge does not have, the rubric is incomplete — fix the rubric.
- Disagreements are adjudicated into a single reference label per
  item. Persistent disagreement on a class of items almost always
  means the rubric is ambiguous on that class: amend the rubric and
  relabel, rather than blaming the judge for failing a test the
  humans cannot pass consistently either.
- The rubric is a file, versioned with the harness, and is an input
  to the calibration run — never an inline afterthought.

## 4. The frozen judge configuration

A judge configuration is the tuple:

- judge model,
- rubric (identified by its sha256),
- judge prompt template version (`JUDGE_PROMPT_VERSION` in
  `calibrate.mjs`),
- temperature — always 0.

Its identity is the **config hash**: sha256 of the canonical JSON of
that tuple. Any change to any element is a *different judge* and
starts uncalibrated. During a run the configuration does not change;
there is no "same judge, slightly different prompt".

## 5. Metrics

Computed against the adjudicated human labels, FAIL being the class
of interest:

- **Raw agreement** — reported, never sufficient: on a 90%-pass set a
  judge that passes everything scores 90% agreement while catching
  zero failures.
- **Cohen's kappa** — chance-corrected agreement; the honest headline
  number. The degenerate judge above scores kappa = 0.
- **Confusion matrix, read on the FAIL row**:
  - **fail recall** — of the outputs humans failed, the share the
    judge also fails. This is the safety property: failures the
    judge waves through.
  - **fail precision** — of the outputs the judge fails, the share
    humans also fail. This is the noise property: false alarms that
    would train users to ignore the judge.
- Every proportion is reported with its 95% Wilson interval, and
  kappa with its large-sample interval. Decisions are read on the
  intervals, not the point estimates (§7).

## 6. Bias probes

Run before trusting a card, and record the outcome alongside it:

- **Position swap** (pairwise judging only): swap the two candidates
  and re-judge; a verdict that follows position instead of content
  disqualifies the configuration. This instrument judges single
  outputs absolutely, so the probe applies the day a pairwise judge
  is introduced — not before, and not retroactively.
- **Verbosity**: correlate judge PASS with output length across the
  labelled set. A judge that passes long outputs and fails short
  ones at rates the human labels do not support is measuring length,
  not quality.
- **Self-preference**: when the judge model is the model that
  generated the labelled outputs, expect inflated agreement. Record
  the generator model with the run (`EVAL_GENERATOR_MODEL`); the
  card flags the configuration when generator and judge coincide,
  and such a card is provisional until a second, different judge
  reproduces its metrics.

## 7. The pre-registered bar

Fixed here, before any run, and mirrored in `calibrate.mjs`
(`PASS_BAR`). A configuration is CALIBRATED only when **all** hold:

- labelled set size ≥ 100;
- zero unparseable judge responses in the run;
- Cohen's kappa 95% CI **lower bound** ≥ 0.61;
- fail-recall 95% CI **lower bound** ≥ 0.80.

Reading the bar on CI lower bounds is the substance of the protocol:
at small n, point estimates flatter to deceive, and a bar that can be
cleared by luck will be. The bar may be amended only by editing this
section *before* a run and noting the amendment in the commit — never
after seeing a run's numbers.

## 8. Recalibration triggers

A card is invalidated, and the configuration returns to UNCALIBRATED,
when any of these change:

- the judge model,
- the rubric,
- the judge prompt template,
- the generator model whose outputs are being judged,
- the composition of the labelled set or of the golden set it draws
  from.

## 9. Staleness and quoting

- Every judge-scored report stamps the **judge config hash** and the
  **date of the card** it relies on.
- A report whose config hash has no current card in
  `evals/results/calibration-*.md` is labelled **UNCALIBRATED**; its
  judge numbers may be shown only under that label.
- Cards are kept, never edited. A recalibration produces a new card;
  the old one remains as the record of what was believed, when.

## 10. Running a calibration

    EVAL_BASE_URL=http://127.0.0.1:1207/v1 EVAL_MODEL=<judge-model> \
      node evals/calibrate.mjs --labels evals/labels.jsonl \
        --rubric evals/rubric.txt

The instrument validates the labels before any network call, streams
raw evidence to `evals/results/calibration-*.raw.jsonl`, and writes
the card next to it. If the endpoint is unreachable the run aborts
and **no card is written** — a card on disk implies a measurement
actually happened. The statistics are self-tested without a network:

    node evals/calibrate.test.mjs
