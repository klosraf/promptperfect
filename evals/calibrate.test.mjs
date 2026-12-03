#!/usr/bin/env node
/**
 * Self-test for the calibration instrument's statistics. No network:
 * synthetic human/judge pairs whose expected values are computed by
 * hand in the comments below. Exits non-zero on any failed assertion.
 *
 *   node evals/calibrate.test.mjs
 */
import {
  calibrationVerdict,
  cohensKappa,
  computeStats,
  failPrecision,
  failRecall,
  judgeConfigHash,
  parseLabels,
  parseVerdict,
  rawAgreement,
  wilsonInterval,
} from "./calibrate.mjs";

let failures = 0;
function check(name, cond, detail = "") {
  if (cond) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL - ${name}${detail ? ` (${detail})` : ""}`);
  }
}
function near(name, actual, expected, tol) {
  check(name, typeof actual === "number" && Math.abs(actual - expected) <= tol, `got ${actual}, want ${expected} ±${tol}`);
}
function pairs({ failFail = 0, failPass = 0, passFail = 0, passPass = 0 }) {
  return [
    ...Array.from({ length: failFail }, () => ({ human: "fail", judge: "fail" })),
    ...Array.from({ length: failPass }, () => ({ human: "fail", judge: "pass" })),
    ...Array.from({ length: passFail }, () => ({ human: "pass", judge: "fail" })),
    ...Array.from({ length: passPass }, () => ({ human: "pass", judge: "pass" })),
  ];
}

// ---------------------------------------------------------------------------
// Case 1 — a known 2x2 table (n=100), computed by hand:
//   human FAIL 40 (judge FAIL 30, judge PASS 10)
//   human PASS 60 (judge FAIL 5,  judge PASS 55)
//   po = 85/100 = 0.85
//   pe = 0.40*0.35 + 0.60*0.65 = 0.14 + 0.39 = 0.53
//   kappa = (0.85 - 0.53) / (1 - 0.53) = 0.32/0.47 = 0.680851...
//   fail recall = 30/40 = 0.75; fail precision = 30/35 = 0.857142...
//   Wilson 95% for 85/100 = [0.767164, 0.906941] (hand-computed)
//   Verdict: NOT CALIBRATED — kappa CI lower bound ≈ 0.532 < 0.61 and
//   fail-recall CI lower bound ≈ 0.598 < 0.80. Point estimates that
//   "look fine" do not clear the bar at n=100; that is the point.
// ---------------------------------------------------------------------------
const case1 = pairs({ failFail: 30, failPass: 10, passFail: 5, passPass: 55 });
near("case1 agreement", rawAgreement(case1), 0.85, 1e-12);
near("case1 kappa", cohensKappa(case1), 0.32 / 0.47, 1e-9);
near("case1 fail recall", failRecall(case1), 0.75, 1e-12);
near("case1 fail precision", failPrecision(case1), 30 / 35, 1e-9);
const w1 = wilsonInterval(85, 100);
near("case1 wilson low", w1.low, 0.767164, 2e-3);
near("case1 wilson high", w1.high, 0.906941, 2e-3);
const stats1 = computeStats(case1);
check("case1 verdict NOT CALIBRATED", calibrationVerdict(stats1).verdict === "NOT CALIBRATED");

// ---------------------------------------------------------------------------
// Case 2 — the degenerate judge that passes everything (n=100):
//   human FAIL 20 all judged PASS; human PASS 80 all judged PASS.
//   agreement = 0.80 (looks respectable), pe = 0.80, so kappa = 0
//   exactly, and fail recall = 0/20 = 0. This is the judge the
//   confusion matrix exists to expose.
// ---------------------------------------------------------------------------
const case2 = pairs({ failPass: 20, passPass: 80 });
near("case2 agreement", rawAgreement(case2), 0.8, 1e-12);
near("case2 kappa is 0", cohensKappa(case2), 0, 1e-12);
near("case2 fail recall is 0", failRecall(case2), 0, 1e-12);
check("case2 fail precision undefined", failPrecision(case2) === null);
check("case2 verdict NOT CALIBRATED", calibrationVerdict(computeStats(case2)).verdict === "NOT CALIBRATED");

// ---------------------------------------------------------------------------
// Case 3 — a perfect judge (n=100): 30 human FAIL, 70 human PASS,
// judge identical on every item.
//   po = 1, pe = 0.3*0.3 + 0.7*0.7 = 0.58, kappa = (1-0.58)/0.42 = 1.
//   fail recall = 30/30 = 1, Wilson 95% lower bound ≈ 0.886 >= 0.80.
//   kappa CI collapses to [1, 1]. Verdict: CALIBRATED.
// ---------------------------------------------------------------------------
const case3 = pairs({ failFail: 30, passPass: 70 });
near("case3 kappa is 1", cohensKappa(case3), 1, 1e-12);
near("case3 agreement is 1", rawAgreement(case3), 1, 1e-12);
near("case3 fail recall is 1", failRecall(case3), 1, 1e-12);
const stats3 = computeStats(case3);
near("case3 fail-recall CI low", stats3.failRecallCi?.low, 0.886, 2e-3);
check("case3 verdict CALIBRATED", calibrationVerdict(stats3).verdict === "CALIBRATED");

// Undersized sets never calibrate, even with a perfect judge (n=10 < 100).
const tiny = pairs({ failFail: 3, passPass: 7 });
check("tiny set NOT CALIBRATED", calibrationVerdict(computeStats(tiny)).verdict === "NOT CALIBRATED");

// Judge errors (unparseable verdicts) block calibration too.
check(
  "judge errors block CALIBRATED",
  calibrationVerdict(stats3, { judgeErrors: 1 }).verdict === "NOT CALIBRATED",
);

// ---------------------------------------------------------------------------
// Labels parsing: valid lines parse; malformed lines fail loudly and
// name the line number.
// ---------------------------------------------------------------------------
const good = parseLabels(
  '{"id":"a","prompt":"p","output":"o","human":"pass"}\n{"id":"b","lang":"es","prompt":"p","output":"o","human":"fail"}\n',
);
check("parseLabels parses 2 items", good.length === 2 && good[1].lang === "es");
let threw = "";
try {
  parseLabels('{"id":"a","prompt":"p","output":"o","human":"pass"}\n{"id":"b","human":"maybe"}\n');
} catch (e) {
  threw = e.message;
}
check("parseLabels rejects bad human with line number", threw.includes("line 2"), threw);

// Verdict parsing: the last VERDICT line wins; none means null.
check("parseVerdict last wins", parseVerdict("VERDICT: PASS\nmore text\nVERDICT: FAIL") === "fail");
check("parseVerdict none is null", parseVerdict("no verdict here") === null);

// Config hash: stable for identical configs, changes with the rubric.
const cfg = { model: "m", temperature: 0, rubric: "r1", judgePromptVersion: 1 };
check(
  "config hash stable",
  judgeConfigHash(cfg).configHash === judgeConfigHash({ ...cfg }).configHash,
);
check(
  "config hash changes with rubric",
  judgeConfigHash(cfg).configHash !== judgeConfigHash({ ...cfg, rubric: "r2" }).configHash,
);

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed`);
  process.exit(1);
}
console.log("\nAll calibration self-test assertions passed");
