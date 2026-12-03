#!/usr/bin/env node
/**
 * Self-test for the golden-set regression comparison. No network:
 * synthetic golden cases and raw evidence whose expected verdicts are
 * fixed by construction below. Exits non-zero on any failed assertion.
 *
 *   node evals/compare.test.mjs
 *
 * Semantics under test (see compare.mjs header):
 *   - a baseline full-pass case that fails now is a regression (exit 1);
 *   - a baseline case MISSING from the current run is also a
 *     regression — the case set must never shrink silently;
 *   - a case present only in the current run is new, not a regression;
 *   - missing or unparseable input is a tooling error (exit 2),
 *     distinct from a regression.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { compareRuns, evaluateRecord, evaluateRun, parseGolden, parseRaw, runCompare } from "./compare.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const comparePath = join(here, "compare.mjs");

let failures = 0;
function check(name, cond, detail = "") {
  if (cond) {
    console.log(`ok - ${name}`);
  } else {
    failures += 1;
    console.error(`FAIL - ${name}${detail ? ` (${detail})` : ""}`);
  }
}

// --- Synthetic fixtures ---
// A golden case with no preserve/cover requirements: the output below
// passes by construction (three regions in order, both change lines
// tagged, the quoted ADD span present verbatim in the improved text,
// length ratio ≈ 130/26 ≈ 5 inside [0.4, 8]).
const PASS_OUT = [
  "Write a four-line poem about the sea. Keep every line under ten words and end on a concrete image a reader can picture and check.",
  "---EXPLANATION---",
  "Tightened the request with a fixed shape and a checkable ending.",
  "---CHANGES---",
  "- [ADD] «four-line poem» — fixes the output shape",
  "- [STRUCTURE] Single instruction instead of fragments",
].join("\n");
const FAIL_OUT = "A poem about the sea, improved.";

const goldenText = ["case-a", "case-b", "case-c"]
  .map((id) =>
    JSON.stringify({ id, lang: "en", mode: "better", input: "write a poem about the sea", preserve: [], cover: [] }),
  )
  .join("\n");
const golden = parseGolden(goldenText, "test golden");

const rec = (id, out) => ({ id, ms: 1, finish: "stop", error: "", out });
const errRec = (id) => ({ id, ms: 1, finish: "", error: "connect ECONNREFUSED", out: "" });
const rawOf = (...records) => parseRaw(records.map((r) => JSON.stringify(r)).join("\n"), "test raw");
const run = (...records) => evaluateRun(golden, rawOf(...records));

// Sanity of the mirrored assertions themselves.
check("passing output fully passes", evaluateRecord(golden.get("case-a"), rec("case-a", PASS_OUT)).pass === true);
check("unstructured output fails", evaluateRecord(golden.get("case-a"), rec("case-a", FAIL_OUT)).pass === false);
check("error record never passes", evaluateRecord(golden.get("case-a"), errRec("case-a")).pass === false);

// 1. No regression: a stable pass and a fail that improves.
{
  const cmp = compareRuns(run(rec("case-a", PASS_OUT), rec("case-b", FAIL_OUT)), run(rec("case-a", PASS_OUT), rec("case-b", PASS_OUT)));
  check("no-regression scenario has zero regressions", cmp.regressions.length === 0, JSON.stringify(cmp.regressions));
  check("improvement is reported as improved", cmp.improved.includes("case-b"));
}

// 2. One regressed case: detected and named.
{
  const cmp = compareRuns(run(rec("case-a", PASS_OUT)), run(rec("case-a", FAIL_OUT)));
  check("regressed case is detected", cmp.regressions.length === 1 && cmp.regressions[0].id === "case-a", JSON.stringify(cmp.regressions));
}

// 2b. A case whose current record is an endpoint error also regresses.
{
  const cmp = compareRuns(run(rec("case-a", PASS_OUT)), run(errRec("case-a")));
  check("error record counts as a lost pass", cmp.regressions.length === 1 && cmp.regressions[0].id === "case-a");
}

// 3. A case present only in the current run is new, not a regression.
{
  const cmp = compareRuns(run(rec("case-a", PASS_OUT)), run(rec("case-a", PASS_OUT), rec("case-b", PASS_OUT)));
  check("new case is reported as new", cmp.newCases.includes("case-b"));
  check("new case is not a regression", cmp.regressions.length === 0);
}

// 4. A baseline case missing from the current run counts as a regression.
{
  const cmp = compareRuns(run(rec("case-a", PASS_OUT), rec("case-b", PASS_OUT)), run(rec("case-a", PASS_OUT)));
  check(
    "missing case counts as regression",
    cmp.regressions.length === 1 && cmp.regressions[0].id === "case-b" && /missing/.test(cmp.regressions[0].reason),
    JSON.stringify(cmp.regressions),
  );
}

// 5. Records outside the golden set are skipped, never regressions.
{
  const cmp = compareRuns(run(rec("case-a", PASS_OUT)), run(rec("case-a", PASS_OUT), rec("ghost-01", PASS_OUT)));
  check("unknown id is skipped", cmp.skipped.current.includes("ghost-01"));
  check("unknown id is not a regression", cmp.regressions.length === 0);
}

// 6. End-to-end CLI exit codes against real files.
{
  const dir = mkdtempSync(join(tmpdir(), "pp-compare-test-"));
  const goldenPath = join(dir, "golden.jsonl");
  writeFileSync(goldenPath, goldenText + "\n");
  const write = (name, records) => {
    const p = join(dir, name);
    writeFileSync(p, records.map((r) => JSON.stringify(r)).join("\n") + "\n");
    return p;
  };
  const cli = (args) => spawnSync(process.execPath, [comparePath, ...args], { encoding: "utf8" });

  const basePass = write("base-pass.jsonl", [rec("case-a", PASS_OUT)]);
  const curPass = write("cur-pass.jsonl", [rec("case-a", PASS_OUT)]);
  const curFail = write("cur-fail.jsonl", [rec("case-a", FAIL_OUT)]);

  const okRun = cli(["--baseline", basePass, "--current", curPass, "--golden", goldenPath]);
  check("CLI exits 0 with no regression", okRun.status === 0, `status ${okRun.status}: ${okRun.stderr}`);
  check("CLI prints the delta table", okRun.stdout.includes("case-a") && okRun.stdout.includes("NO REGRESSIONS"));

  const badRun = cli(["--baseline", basePass, "--current", curFail, "--golden", goldenPath]);
  check("CLI exits 1 on regression", badRun.status === 1, `status ${badRun.status}`);
  check("CLI names the regressed case", badRun.stdout.includes("REGRESSIONS") && badRun.stdout.includes("case-a"));

  const malformed = join(dir, "malformed.jsonl");
  writeFileSync(malformed, "this is not json\n");
  const malformedRun = cli(["--baseline", basePass, "--current", malformed, "--golden", goldenPath]);
  check("CLI exits 2 on unparseable input", malformedRun.status === 2, `status ${malformedRun.status}`);
  check("CLI explains the tooling error", /not valid JSON/.test(malformedRun.stderr));

  const missingRun = cli(["--baseline", join(dir, "does-not-exist.jsonl"), "--current", curPass, "--golden", goldenPath]);
  check("CLI exits 2 on a missing input file", missingRun.status === 2, `status ${missingRun.status}`);

  const { exitCode } = runCompare({ baselinePath: basePass, currentPath: curFail, goldenPath });
  check("runCompare agrees with the CLI on regressions", exitCode === 1);
}

if (failures > 0) {
  console.error(`\n${failures} assertion(s) failed`);
  process.exit(1);
}
console.log("\nall compare self-test assertions passed");
