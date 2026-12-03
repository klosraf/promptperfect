# Golden-set evaluation

Deterministic contract-compliance evaluation for the optimizer, over a
fixed bilingual golden set (`golden.jsonl`, EN/ES across modes).

    EVAL_BASE_URL=http://127.0.0.1:1207/v1 EVAL_MODEL=klosraf/qwen3-4b node evals/run.mjs

The runner imports the app's real system prompts from
`src/lib/prompts.ts` (bundled at run time with esbuild — never copied),
calls any OpenAI-compatible endpoint, and asserts, per case:

- the three-region structure (`---EXPLANATION---` / `---CHANGES---`),
- change-list tagging with the single-method vocabulary,
- verbatim compliance of quoted spans (REPLACE: before ∈ original and
  after ∈ improved; ADD: after ∈ improved) — the same spans the
  per-change review feature relies on,
- preservation of required substrings (e.g. `{{variables}}`),
- the case's coverage keyword groups (constraints / output shape /
  success), and a length sanity band.

Reports land in `results/` with the full protocol header (endpoint,
model, temperature, n, date). No LLM judge is used and no quality score
is claimed: this measures contract compliance, which is the part that
can be asserted mechanically. Quality judgement remains a human/rubric
exercise on top of these reports.

## Judge track (calibration-gated)

An LLM judge exists only as a calibration instrument, never as a gate.
The protocol is [`JUDGE-CALIBRATION.md`](JUDGE-CALIBRATION.md) — read
it before quoting any judge number. In short: a frozen judge
configuration (model + rubric + judge prompt, temperature 0) is
measured against a human-labelled set (100–200 items, EN and ES
slices) and earns a calibration card in `results/` only if it clears
the pre-registered bar on the confidence-interval lower bounds
(kappa ≥ 0.61, fail recall ≥ 0.80).

    EVAL_BASE_URL=http://127.0.0.1:1207/v1 EVAL_MODEL=<judge-model> \
      node evals/calibrate.mjs --labels evals/labels.jsonl --rubric evals/rubric.txt

Until a current card says CALIBRATED for the exact configuration that
produced them, judge numbers are report-only and any report carrying
them is labelled UNCALIBRATED. The deterministic track above remains
the only blocking gate, and nothing in the judge track is wired into
`run.mjs`'s pass/fail. `labels.example.jsonl` shows the label format
(synthetic examples only, not a labelled set). The instrument's
statistics are self-tested without a network:

    node evals/calibrate.test.mjs
