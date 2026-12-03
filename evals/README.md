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

## CI gate for prompt-contract changes

`.github/workflows/evals.yml` borrows the gating shape of hosted eval
tools — run on every relevant change, post a per-case delta, block on
regression — but runs this repo's own deterministic harness. It
triggers on pull requests and on pushes to `main` that touch the
meta-prompts or the contract (`src/lib/prompts.ts`,
`src/lib/structuredChanges.ts`, `src/lib/delimiter.ts`,
`src/lib/optimizationObject.ts`, `evals/**`, or the workflow itself).

To enable it, set repository secrets:

- `PP_EVAL_BASE_URL` — an OpenAI-compatible endpoint the runner can
  reach (without it the gate stays unconfigured, see below),
- `PP_EVAL_MODEL` — model id (optional; defaults to the harness's own
  default),
- `PP_EVAL_API_KEY` — bearer key for the endpoint (optional).

Semantics:

- The baseline is the newest committed `evals/results/*.raw.jsonl`;
  it advances only when a run's raw evidence is committed, which has
  always been the practice for this harness.
- A case that fully passed in the baseline and fails — or is
  missing — in the current run is a regression and fails the job
  (`evals/compare.mjs` exits 1). New and improved cases never fail
  it. The full delta table lands in the step summary, in a PR
  comment that is updated in place, and in a build artifact.
- Unconfigured never blocks: with no `PP_EVAL_BASE_URL` secret the
  job writes "Eval gate: NOT CONFIGURED" to the step summary and
  exits 0. A broken gate (harness crash, unparseable evidence) is
  red but worded as a tooling error (`compare.mjs` exits 2), never
  as a regression.
- Judge scores never gate. The judge track above is
  calibration-gated and report-only; see
  [`JUDGE-CALIBRATION.md`](JUDGE-CALIBRATION.md).

Local use and self-test (no network):

    node evals/compare.mjs --baseline <old.raw.jsonl> --current <new.raw.jsonl>
    node evals/compare.test.mjs
