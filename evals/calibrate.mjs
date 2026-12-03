#!/usr/bin/env node
/**
 * Judge calibration instrument for the golden-set harness.
 *
 * Protocol (read before quoting any number): evals/JUDGE-CALIBRATION.md.
 * This instrument measures ONE frozen judge configuration (model +
 * rubric + judge prompt, temperature 0) against a human-labelled set
 * and writes a calibration card under evals/results/. It never gates
 * anything: the deterministic track (run.mjs) is the only blocking
 * gate, and judge numbers are report-only until a current card says
 * CALIBRATED against the pre-registered bar.
 *
 * Usage:
 *   EVAL_BASE_URL=http://127.0.0.1:1207/v1 EVAL_MODEL=klosraf/qwen3-4b \
 *     node evals/calibrate.mjs --labels evals/labels.jsonl \
 *       --rubric evals/rubric.txt
 * Optional: EVAL_GENERATOR_MODEL names the model that produced the
 * labelled outputs; if it equals the judge model the card flags the
 * self-preference probe as required.
 *
 * Failure contract: malformed labels or an unreachable endpoint abort
 * the run with a clear message and NO card is written — a card on disk
 * implies a measurement actually happened.
 */
import { createHash } from "node:crypto";
import { appendFileSync, readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

/** Version of the fixed judge prompt template below. Part of the config hash. */
export const JUDGE_PROMPT_VERSION = 1;
/** Pre-registered pass bar (JUDGE-CALIBRATION.md §7). Fixed before any run. */
export const PASS_BAR = { kappa: 0.61, failRecall: 0.8 };
/** Protocol minimum for a decision-grade labelled set (§2). */
export const MIN_SET_SIZE = 100;
const Z95 = 1.96;

// ---------------------------------------------------------------------------
// Statistics (pure; exercised by calibrate.test.mjs without any network).
// A "pair" is { human: "pass"|"fail", judge: "pass"|"fail" }. FAIL is the
// class of interest: the confusion matrix is read on the FAIL row.
// ---------------------------------------------------------------------------

export function confusionMatrix(pairs) {
  const m = { failFail: 0, failPass: 0, passFail: 0, passPass: 0, n: pairs.length };
  for (const p of pairs) {
    if (p.human === "fail" && p.judge === "fail") m.failFail += 1;
    else if (p.human === "fail" && p.judge === "pass") m.failPass += 1;
    else if (p.human === "pass" && p.judge === "fail") m.passFail += 1;
    else if (p.human === "pass" && p.judge === "pass") m.passPass += 1;
  }
  return m;
}

export function rawAgreement(pairs) {
  if (pairs.length === 0) return NaN;
  const m = confusionMatrix(pairs);
  return (m.failFail + m.passPass) / m.n;
}

export function cohensKappa(pairs) {
  if (pairs.length === 0) return NaN;
  const m = confusionMatrix(pairs);
  const po = (m.failFail + m.passPass) / m.n;
  const pHumanFail = (m.failFail + m.failPass) / m.n;
  const pJudgeFail = (m.failFail + m.passFail) / m.n;
  const pe = pHumanFail * pJudgeFail + (1 - pHumanFail) * (1 - pJudgeFail);
  if (pe >= 1) return po >= 1 ? 1 : 0;
  return (po - pe) / (1 - pe);
}

/** Share of human-labelled failures the judge also fails. Null when the set has no human failures. */
export function failRecall(pairs) {
  const m = confusionMatrix(pairs);
  const denom = m.failFail + m.failPass;
  return denom === 0 ? null : m.failFail / denom;
}

/** Share of the judge's failures that are real failures. Null when the judge fails nothing. */
export function failPrecision(pairs) {
  const m = confusionMatrix(pairs);
  const denom = m.failFail + m.passFail;
  return denom === 0 ? null : m.failFail / denom;
}

/** 95% Wilson score interval for a binomial proportion. */
export function wilsonInterval(successes, n, z = Z95) {
  if (n === 0) return { low: 0, high: 1 };
  const p = successes / n;
  const denom = 1 + (z * z) / n;
  const center = (p + (z * z) / (2 * n)) / denom;
  const margin = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, center - margin), high: Math.min(1, center + margin) };
}

/**
 * Large-sample interval for kappa, SE ≈ sqrt(po(1-po) / (n (1-pe)^2)).
 * An approximation — good enough to keep the pass bar honest (the bar is
 * read on the lower bound, never on the point estimate).
 */
export function kappaInterval(pairs, z = Z95) {
  const kappa = cohensKappa(pairs);
  if (pairs.length === 0 || Number.isNaN(kappa)) return { estimate: kappa, low: NaN, high: NaN };
  const m = confusionMatrix(pairs);
  const po = (m.failFail + m.passPass) / m.n;
  const pHumanFail = (m.failFail + m.failPass) / m.n;
  const pJudgeFail = (m.failFail + m.passFail) / m.n;
  const pe = pHumanFail * pJudgeFail + (1 - pHumanFail) * (1 - pJudgeFail);
  const se = pe >= 1 ? 0 : Math.sqrt((po * (1 - po)) / (m.n * (1 - pe) * (1 - pe)));
  return {
    estimate: kappa,
    low: Math.max(-1, kappa - z * se),
    high: Math.min(1, kappa + z * se),
  };
}

export function computeStats(pairs) {
  const matrix = confusionMatrix(pairs);
  const n = matrix.n;
  const agreement = rawAgreement(pairs);
  const kappaCi = kappaInterval(pairs);
  const recall = failRecall(pairs);
  return {
    n,
    matrix,
    agreement,
    agreementCi: n === 0 ? null : wilsonInterval(matrix.failFail + matrix.passPass, n),
    kappa: kappaCi.estimate,
    kappaCi: n === 0 ? null : kappaCi,
    failRecall: recall,
    failRecallCi:
      recall === null ? null : wilsonInterval(matrix.failFail, matrix.failFail + matrix.failPass),
    failPrecision: failPrecision(pairs),
  };
}

/**
 * The pre-registered verdict. CALIBRATED only when every leg clears:
 * set size, zero judge errors, and both metrics' 95% CI lower bounds at
 * or above the bar. Reasons are returned either way so the card can
 * show its basis.
 */
export function calibrationVerdict(stats, { judgeErrors = 0 } = {}) {
  const reasons = [];
  if (stats.n < MIN_SET_SIZE) {
    reasons.push(
      `labelled set size n=${stats.n} is below the protocol minimum of ${MIN_SET_SIZE} (JUDGE-CALIBRATION.md §2)`,
    );
  }
  if (judgeErrors > 0) {
    reasons.push(`${judgeErrors} judge response(s) had no parseable VERDICT line`);
  }
  if (stats.failRecall === null) {
    reasons.push("the labelled set contains no human-labelled failures, so fail recall is undefined");
  }
  if (stats.kappaCi === null || !(stats.kappaCi.low >= PASS_BAR.kappa)) {
    reasons.push(
      `Cohen's kappa 95% CI lower bound ${fmt(stats.kappaCi?.low)} is below the pre-registered ${PASS_BAR.kappa}`,
    );
  }
  if (stats.failRecallCi === null || !(stats.failRecallCi.low >= PASS_BAR.failRecall)) {
    reasons.push(
      `fail-recall 95% CI lower bound ${fmt(stats.failRecallCi?.low)} is below the pre-registered ${PASS_BAR.failRecall}`,
    );
  }
  return { verdict: reasons.length === 0 ? "CALIBRATED" : "NOT CALIBRATED", reasons };
}

// ---------------------------------------------------------------------------
// Judge configuration identity: sha256 over the canonical config JSON.
// ---------------------------------------------------------------------------

export function judgeConfigHash({ model, temperature, rubric, judgePromptVersion }) {
  const rubricHash = createHash("sha256").update(rubric, "utf8").digest("hex");
  const canonical = JSON.stringify({ judgePromptVersion, model, rubricHash, temperature });
  return {
    rubricHash,
    configHash: createHash("sha256").update(canonical, "utf8").digest("hex"),
  };
}

// ---------------------------------------------------------------------------
// Labels: one JSON object per line, {id, prompt, output, human}.
// Validation is loud and happens before any network call.
// ---------------------------------------------------------------------------

export function parseLabels(text) {
  const items = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!line || !line.trim()) continue;
    const where = `labels line ${i + 1}`;
    let obj;
    try {
      obj = JSON.parse(line);
    } catch (e) {
      throw new Error(`${where}: invalid JSON (${e.message})`);
    }
    if (typeof obj.id !== "string" || obj.id.trim() === "") {
      throw new Error(`${where}: "id" must be a non-empty string`);
    }
    if (typeof obj.prompt !== "string") throw new Error(`${where}: "prompt" must be a string`);
    if (typeof obj.output !== "string") throw new Error(`${where}: "output" must be a string`);
    if (obj.human !== "pass" && obj.human !== "fail") {
      throw new Error(`${where}: "human" must be "pass" or "fail", got ${JSON.stringify(obj.human)}`);
    }
    if (obj.lang !== undefined && typeof obj.lang !== "string") {
      throw new Error(`${where}: "lang" must be a string when present`);
    }
    items.push(obj);
  }
  if (items.length === 0) throw new Error("labels file contains no items");
  return items;
}

// ---------------------------------------------------------------------------
// Judge prompt (fixed template; JUDGE_PROMPT_VERSION is part of its identity).
// ---------------------------------------------------------------------------

export function buildJudgeMessages(item, rubric) {
  const system = [
    "You are a strict evaluation judge. Apply the rubric below to the",
    "candidate output and decide whether it passes or fails the rubric.",
    "Judge only against the rubric; do not reward effort or style the",
    "rubric does not ask for.",
    "",
    "RUBRIC:",
    rubric,
    "",
    "Give brief reasoning first, then finish with exactly one final line:",
    "VERDICT: PASS",
    "or",
    "VERDICT: FAIL",
  ].join("\n");
  const user = `Original prompt:\n${item.prompt}\n\nCandidate output:\n${item.output}`;
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

/** The last VERDICT line wins; null when the judge produced none. */
export function parseVerdict(text) {
  const matches = [...(text || "").matchAll(/VERDICT:\s*(PASS|FAIL)/gi)];
  if (matches.length === 0) return null;
  const last = matches[matches.length - 1];
  return last && last[1] ? last[1].toLowerCase() : null;
}

// ---------------------------------------------------------------------------
// Transport (same pattern as run.mjs).
// ---------------------------------------------------------------------------

/**
 * POST JSON via node:http directly. The global fetch (undici) kills
 * bodies at ~300 s by default; node:http has no such ceiling, and the
 * explicit timeout below is the only one that applies.
 */
function postJson(urlString, body, headers, timeoutMs) {
  return new Promise((resolvePromise, reject) => {
    const url = new URL(urlString);
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      {
        hostname: url.hostname,
        port: url.port,
        path: url.pathname + url.search,
        method: "POST",
        headers: { "Content-Type": "application/json", ...headers },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolvePromise({ status: res.statusCode ?? 0, text: Buffer.concat(chunks).toString("utf8") }),
        );
      },
    );
    req.on("timeout", () => req.destroy(new Error(`request timeout after ${timeoutMs} ms`)));
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

// ---------------------------------------------------------------------------
// Formatting helpers (report voice follows run.mjs).
// ---------------------------------------------------------------------------

function fmt(x, digits = 3) {
  return typeof x === "number" && !Number.isNaN(x) ? x.toFixed(digits) : "n/a";
}
function pct(x, num, den) {
  return den === 0 || x === null || x === undefined || Number.isNaN(x)
    ? "n/a"
    : `${(100 * x).toFixed(1)}% (${num}/${den})`;
}
function ciText(ci) {
  return ci ? `[${fmt(ci.low)}, ${fmt(ci.high)}]` : "n/a";
}

function statsBlock(title, stats) {
  const m = stats.matrix;
  return `### ${title}

- Raw agreement: ${pct(stats.agreement, m.failFail + m.passPass, stats.n)}, 95% Wilson CI ${ciText(stats.agreementCi)}
- Cohen's kappa: ${fmt(stats.kappa)}, 95% CI ${ciText(stats.kappaCi)}
- Fail recall: ${pct(stats.failRecall, m.failFail, m.failFail + m.failPass)}, 95% Wilson CI ${ciText(stats.failRecallCi)}
- Fail precision: ${pct(stats.failPrecision, m.failFail, m.failFail + m.passFail)}

|  | Judge FAIL | Judge PASS |
| --- | --- | --- |
| Human FAIL | ${m.failFail} | ${m.failPass} |
| Human PASS | ${m.passFail} | ${m.passPass} |
`;
}

// ---------------------------------------------------------------------------
// CLI.
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--labels") args.labels = argv[i + 1];
    if (argv[i] === "--rubric") args.rubric = argv[i + 1];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.labels || !args.rubric) {
    console.error("Usage: node evals/calibrate.mjs --labels <labels.jsonl> --rubric <rubric.txt>");
    process.exit(1);
  }
  let labelText;
  try {
    labelText = readFileSync(args.labels, "utf8");
  } catch (e) {
    console.error(`Cannot read labels file ${args.labels}: ${e.message}`);
    process.exit(1);
  }
  let items;
  try {
    items = parseLabels(labelText);
  } catch (e) {
    console.error(`Invalid labels file ${args.labels}: ${e.message}`);
    process.exit(1);
  }
  let rubric;
  try {
    rubric = readFileSync(args.rubric, "utf8").trim();
  } catch (e) {
    console.error(`Cannot read rubric file ${args.rubric}: ${e.message}`);
    process.exit(1);
  }
  if (!rubric) {
    console.error(`Rubric file ${args.rubric} is empty`);
    process.exit(1);
  }

  const BASE = (process.env.EVAL_BASE_URL || "http://127.0.0.1:1207/v1").replace(/\/$/, "");
  const MODEL = process.env.EVAL_MODEL || "klosraf/qwen3-4b";
  const KEY = process.env.EVAL_API_KEY || "local";
  const GENERATOR_MODEL = process.env.EVAL_GENERATOR_MODEL || "";
  const TEMP = 0;
  const MAX_TOKENS = Number(process.env.EVAL_MAX_TOKENS || 1500);
  const timeoutMs = Number(process.env.EVAL_TIMEOUT_MS || 900000);

  const { rubricHash, configHash } = judgeConfigHash({
    model: MODEL,
    temperature: TEMP,
    rubric,
    judgePromptVersion: JUDGE_PROMPT_VERSION,
  });

  const stamp = `calibration-${new Date().toISOString().slice(0, 10)}-${MODEL.replace(/[^a-z0-9]+/gi, "-")}-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}`;
  const rawFile = join(here, "results", `${stamp}.raw.jsonl`);
  mkdirSync(join(here, "results"), { recursive: true });

  const pairs = [];
  const pairsByLang = new Map();
  let judgeErrors = 0;
  for (const item of items) {
    const t0 = Date.now();
    let out = "";
    let finish = "";
    let res;
    try {
      res = await postJson(
        `${BASE}/chat/completions`,
        {
          model: MODEL,
          temperature: TEMP,
          max_tokens: MAX_TOKENS,
          messages: buildJudgeMessages(item, rubric),
        },
        { Authorization: `Bearer ${KEY}` },
        timeoutMs,
      );
      if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
    } catch (e) {
      // Endpoint failure: abort. No card is written, and the partial raw
      // evidence is removed so nothing on disk implies a measurement.
      rmSync(rawFile, { force: true });
      console.error(
        `Calibration aborted on item ${item.id}: ${String(e?.message ?? e)}. No card written.`,
      );
      process.exit(1);
    }
    const json = JSON.parse(res.text);
    out = json.choices?.[0]?.message?.content ?? "";
    finish = json.choices?.[0]?.finish_reason ?? "";
    const verdict = parseVerdict(out);
    if (verdict === null) judgeErrors += 1;
    appendFileSync(
      rawFile,
      JSON.stringify({ id: item.id, lang: item.lang ?? null, ms: Date.now() - t0, finish, human: item.human, verdict, out }) + "\n",
    );
    if (verdict !== null) {
      const pair = { human: item.human, judge: verdict };
      pairs.push(pair);
      if (item.lang) {
        if (!pairsByLang.has(item.lang)) pairsByLang.set(item.lang, []);
        pairsByLang.get(item.lang).push(pair);
      }
    }
    console.log(`${item.id}: human=${item.human} judge=${verdict ?? "UNPARSEABLE"} (${Date.now() - t0} ms)`);
  }

  const stats = computeStats(pairs);
  const { verdict, reasons } = calibrationVerdict(stats, { judgeErrors });
  const langCounts = new Map();
  for (const item of items) {
    const key = item.lang ?? "(unstated)";
    langCounts.set(key, (langCounts.get(key) ?? 0) + 1);
  }
  const langSummary = [...langCounts.entries()].map(([k, v]) => `${k} ${v}`).join(" / ");

  const slices = [...pairsByLang.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([lang, langPairs]) => statsBlock(`Slice: ${lang}`, computeStats(langPairs)))
    .join("\n");
  const selfPreference =
    GENERATOR_MODEL && GENERATOR_MODEL === MODEL
      ? `\n- Generator model: ${GENERATOR_MODEL} — SAME as the judge model: the self-preference probe (JUDGE-CALIBRATION.md §6) is required before this card can be trusted.\n`
      : GENERATOR_MODEL
        ? `\n- Generator model: ${GENERATOR_MODEL}\n`
        : "";

  const md = `# Judge calibration card

Protocol: evals/JUDGE-CALIBRATION.md — read it before quoting any
number from this card. This card is the only evidence that the judge
configuration below may be quoted for reporting. Judge numbers remain
report-only; the deterministic golden-set track (run.mjs) is the only
blocking gate.

- Verdict: **${verdict}**
- Endpoint: ${BASE}
- Judge model: ${MODEL}
- Temperature: ${TEMP}
- Date: ${new Date().toISOString()}
- Labels: ${args.labels} (n=${items.length}; ${langSummary})
- Rubric: ${args.rubric} (sha256 ${rubricHash})
- Judge prompt version: ${JUDGE_PROMPT_VERSION}
- Judge config hash: ${configHash}${selfPreference}
- Judge errors (no parseable VERDICT line): ${judgeErrors}

## Metrics (all judged items, n=${stats.n})

${statsBlock("All items", stats)}
${slices ? `## Per-language slices\n\n${slices}` : ""}
## Verdict basis

${reasons.length === 0 ? "- Every leg of the pre-registered bar clears on its 95% CI lower bound." : reasons.map((r) => `- ${r}`).join("\n")}
`;

  const file = join(here, "results", `${stamp}.md`);
  writeFileSync(file, md);
  console.log(`\nVerdict ${verdict}; agreement ${fmt(stats.agreement)}; kappa ${fmt(stats.kappa)}; card: ${file}`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main();
}
