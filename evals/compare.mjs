#!/usr/bin/env node
/**
 * Regression comparison between two golden-set eval runs.
 *
 *   node evals/compare.mjs --baseline <run.raw.jsonl> --current <run.raw.jsonl>
 *     [--golden <golden.jsonl>]
 *
 * The raw evidence written by run.mjs stores only { id, ms, finish,
 * error, out } per case, so per-case verdicts are recomputed here from
 * `out` against the golden set. splitRegions/checkCase below mirror
 * run.mjs's implementations exactly — run.mjs is a script and exports
 * nothing. The assertions ARE the contract: if one changes, change it
 * in run.mjs first and mirror it here, or this gate silently compares
 * a different contract than the harness measures.
 *
 * Exit codes:
 *   0 — no regression: every case that fully passed in the baseline
 *       still fully passes in the current run.
 *   1 — regression: at least one baseline full-pass case fails in the
 *       current run OR is missing from it. A case set that shrinks
 *       silently is exactly what this gate exists to catch, so a
 *       missing case counts as a regression, never as a pass.
 *   2 — tooling error: an input is missing, unparseable, or otherwise
 *       unusable. Distinct from a regression so CI can word it as a
 *       broken gate, not a broken prompt.
 *
 * Cases present only in the current run are reported as new and never
 * count as regressions. Raw records whose id is not in the golden set
 * are listed as skipped and excluded from both sides: the gate judges
 * the current golden set, and a deliberate golden-set edit is visible
 * in the diff of golden.jsonl itself.
 */
import { readFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

export class CompareError extends Error {}

// --- Contract assertions, mirrored from run.mjs (see header) ---

function splitRegions(text) {
  const expIdx = text.indexOf("---EXPLANATION---");
  const chgIdx = text.indexOf("---CHANGES---");
  if (expIdx === -1 || chgIdx === -1 || chgIdx < expIdx) {
    return { improved: text.trim(), explanation: "", changes: "", structured: false };
  }
  return {
    improved: text.slice(0, expIdx).trim(),
    explanation: text.slice(expIdx + 17, chgIdx).trim(),
    changes: text.slice(chgIdx + 13).trim(),
    structured: true,
  };
}

export function checkCase(c, out) {
  const r = splitRegions(out);
  const checks = {};
  checks.structure = r.structured && r.improved.length > 0;
  const lines = r.changes
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);
  const tagged = lines.filter((l) => /^- \[(ADD|REPLACE|DELETE|EXAMPLE|STRUCTURE)\]/i.test(l));
  checks.tagged = lines.length > 0 && tagged.length >= Math.ceil(lines.length / 2);
  // Verbatim span compliance for quoted REPLACE/ADD changes.
  let spanTotal = 0;
  let spanOk = 0;
  for (const l of tagged) {
    const spans = [...l.matchAll(/«([^»]+)»/g)].map((m) => m[1]);
    const method = /^- \[(\w+)\]/i.exec(l)?.[1]?.toUpperCase();
    if (method === "REPLACE" && spans.length >= 2) {
      spanTotal += 1;
      if (r.improved.includes(spans[1]) && c.input.includes(spans[0])) spanOk += 1;
    } else if (method === "ADD" && spans.length >= 1) {
      spanTotal += 1;
      if (r.improved.includes(spans[0])) spanOk += 1;
    }
  }
  checks.spans = { total: spanTotal, ok: spanOk };
  checks.preserve = (c.preserve || []).every((p) => r.improved.includes(p));
  const low = r.improved.toLowerCase();
  checks.cover = (c.cover || []).map((group) =>
    group.length === 0 ? true : group.some((k) => low.includes(k.toLowerCase())),
  );
  const ratio = r.improved.length / Math.max(1, c.input.length);
  const maxRatio = c.maxRatio ?? 8;
  checks.length = ratio >= 0.4 && ratio <= maxRatio;
  checks.pass =
    checks.structure &&
    checks.tagged &&
    checks.preserve &&
    checks.cover.every(Boolean) &&
    checks.length;
  return { ...checks, ratio };
}

// --- Parsing ---

function parseJsonLines(text, label) {
  const records = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    let parsed;
    try {
      parsed = JSON.parse(line);
    } catch {
      throw new CompareError(`${label}: line ${i + 1} is not valid JSON`);
    }
    records.push(parsed);
  }
  return records;
}

export function parseGolden(text, label = "golden set") {
  const cases = new Map();
  for (const rec of parseJsonLines(text, label)) {
    if (!rec || typeof rec.id !== "string" || typeof rec.input !== "string") {
      throw new CompareError(`${label}: every case needs a string "id" and "input"`);
    }
    if (cases.has(rec.id)) throw new CompareError(`${label}: duplicate case id "${rec.id}"`);
    cases.set(rec.id, rec);
  }
  if (cases.size === 0) throw new CompareError(`${label}: no cases found`);
  return cases;
}

export function parseRaw(text, label) {
  const records = new Map();
  for (const rec of parseJsonLines(text, label)) {
    if (!rec || typeof rec.id !== "string") {
      throw new CompareError(`${label}: every record needs a string "id"`);
    }
    if (records.has(rec.id)) throw new CompareError(`${label}: duplicate record for case "${rec.id}"`);
    records.set(rec.id, rec);
  }
  if (records.size === 0) throw new CompareError(`${label}: no records found`);
  return records;
}

// --- Evaluation ---

const EMPTY_CHECKS = {
  pass: false,
  structure: false,
  tagged: false,
  preserve: false,
  cover: [],
  coverPass: false,
  length: false,
  spans: { total: 0, ok: 0 },
  ratio: 0,
};

export function evaluateRecord(caseDef, record) {
  if (record.error) return { ...EMPTY_CHECKS, error: String(record.error) };
  const checks = checkCase(caseDef, typeof record.out === "string" ? record.out : "");
  return { ...checks, coverPass: checks.cover.every(Boolean), error: "" };
}

export function evaluateRun(golden, raw) {
  const results = new Map();
  const skipped = [];
  for (const [id, record] of raw) {
    const caseDef = golden.get(id);
    if (!caseDef) {
      skipped.push(id);
      continue;
    }
    results.set(id, evaluateRecord(caseDef, record));
  }
  return { results, skipped };
}

// --- Comparison ---

export function compareRuns(baselineRun, currentRun) {
  const ids = [...new Set([...baselineRun.results.keys(), ...currentRun.results.keys()])].sort();
  const rows = [];
  const regressions = [];
  const newCases = [];
  const improved = [];
  for (const id of ids) {
    const b = baselineRun.results.get(id) ?? null;
    const c = currentRun.results.get(id) ?? null;
    let status;
    if (b && !c) {
      status = "missing";
      regressions.push({ id, reason: "missing from the current run" });
    } else if (!b && c) {
      status = "new";
      newCases.push(id);
    } else if (b.pass && !c.pass) {
      status = "regression";
      regressions.push({ id, reason: "fully passed in baseline, does not fully pass now" });
    } else if (!b.pass && c.pass) {
      status = "improved";
      improved.push(id);
    } else {
      status = b.pass ? "stable-pass" : "stable-fail";
    }
    rows.push({ id, baseline: b, current: c, status });
  }
  const totals = (run) => {
    const all = [...run.results.values()];
    const sum = (fn) => all.reduce((a, r) => a + fn(r), 0);
    return {
      n: all.length,
      pass: all.filter((r) => r.pass).length,
      structure: all.filter((r) => r.structure).length,
      tagged: all.filter((r) => r.tagged).length,
      preserve: all.filter((r) => r.preserve).length,
      cover: all.filter((r) => r.coverPass).length,
      length: all.filter((r) => r.length).length,
      spansOk: sum((r) => r.spans.ok),
      spansTotal: sum((r) => r.spans.total),
    };
  };
  return {
    rows,
    regressions,
    newCases,
    improved,
    skipped: { baseline: baselineRun.skipped, current: currentRun.skipped },
    totals: { baseline: totals(baselineRun), current: totals(currentRun) },
  };
}

// --- Rendering ---

const mark = (v) => (v ? "✓" : "✗");
const arrow = (b, c, fmt) => `${b ? fmt(b) : "—"} → ${c ? fmt(c) : "—"}`;
const coverStr = (r) => (r.cover.length === 0 ? "n/a" : r.cover.map(mark).join(""));

export function renderMarkdown(cmp, { baselineLabel, currentLabel }) {
  const cell = (row, fn) => arrow(row.baseline, row.current, fn);
  const lines = [];
  lines.push("# Eval gate — golden-set regression comparison");
  lines.push("");
  lines.push(`- Baseline: \`${baselineLabel}\``);
  lines.push(`- Current: \`${currentLabel}\``);
  lines.push("");
  lines.push("| Case | Full pass | Structure | Tagged | Preserve | Cover | Length | Spans | Δ |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of cmp.rows) {
    lines.push(
      `| ${row.id} | ${cell(row, (r) => (r.pass ? "PASS" : "FAIL"))} | ${cell(row, (r) => mark(r.structure))} | ${cell(row, (r) => mark(r.tagged))} | ${cell(row, (r) => mark(r.preserve))} | ${cell(row, coverStr)} | ${cell(row, (r) => mark(r.length))} | ${cell(row, (r) => `${r.spans.ok}/${r.spans.total}`)} | ${row.status} |`,
    );
  }
  const t = cmp.totals;
  const tot = (fn) => `${fn(t.baseline)} → ${fn(t.current)}`;
  lines.push(
    `| **Total** | **${tot((x) => `${x.pass}/${x.n}`)}** | **${tot((x) => `${x.structure}/${x.n}`)}** | **${tot((x) => `${x.tagged}/${x.n}`)}** | **${tot((x) => `${x.preserve}/${x.n}`)}** | **${tot((x) => `${x.cover}/${x.n}`)}** | **${tot((x) => `${x.length}/${x.n}`)}** | **${tot((x) => `${x.spansOk}/${x.spansTotal}`)}** | |`,
  );
  lines.push("");
  lines.push("## Verdict");
  lines.push("");
  if (cmp.regressions.length === 0) {
    lines.push(
      "NO REGRESSIONS — every case that fully passed in the baseline still fully passes, and no baseline case is missing from the current run.",
    );
  } else {
    lines.push(`REGRESSIONS (${cmp.regressions.length}) — the gate fails:`);
    lines.push("");
    for (const r of cmp.regressions) lines.push(`- \`${r.id}\` — ${r.reason}`);
  }
  if (cmp.newCases.length > 0) {
    lines.push("");
    lines.push(`New cases (not regressions): ${cmp.newCases.map((id) => `\`${id}\``).join(", ")}`);
  }
  if (cmp.improved.length > 0) {
    lines.push("");
    lines.push(`Improved cases: ${cmp.improved.map((id) => `\`${id}\``).join(", ")}`);
  }
  const skipped = [...new Set([...cmp.skipped.baseline, ...cmp.skipped.current])];
  if (skipped.length > 0) {
    lines.push("");
    lines.push(
      `Skipped records (id not in the current golden set, excluded from both sides): ${skipped.map((id) => `\`${id}\``).join(", ")}`,
    );
  }
  lines.push("");
  return lines.join("\n");
}

// --- CLI ---

function parseArgs(argv) {
  const args = { golden: join(here, "golden.jsonl") };
  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === "--baseline" || flag === "--current" || flag === "--golden") {
      const value = argv[i + 1];
      if (!value) throw new CompareError(`missing value for ${flag}`);
      args[flag.slice(2)] = value;
      i += 1;
    } else {
      throw new CompareError(`unknown argument "${flag}"`);
    }
  }
  if (!args.baseline || !args.current) {
    throw new CompareError("usage: node evals/compare.mjs --baseline <raw.jsonl> --current <raw.jsonl> [--golden <golden.jsonl>]");
  }
  return args;
}

function readInput(path, label) {
  try {
    return readFileSync(path, "utf8");
  } catch (e) {
    throw new CompareError(`${label}: cannot read ${path} (${e.message})`);
  }
}

export function runCompare({ baselinePath, currentPath, goldenPath }) {
  const golden = parseGolden(readInput(goldenPath, "golden set"), `golden set (${basename(goldenPath)})`);
  const baselineRaw = parseRaw(readInput(baselinePath, "baseline"), `baseline (${basename(baselinePath)})`);
  const currentRaw = parseRaw(readInput(currentPath, "current"), `current (${basename(currentPath)})`);
  const cmp = compareRuns(evaluateRun(golden, baselineRaw), evaluateRun(golden, currentRaw));
  const markdown = renderMarkdown(cmp, {
    baselineLabel: basename(baselinePath),
    currentLabel: basename(currentPath),
  });
  return { cmp, markdown, exitCode: cmp.regressions.length > 0 ? 1 : 0 };
}

export function main(argv) {
  try {
    const args = parseArgs(argv);
    const { markdown, exitCode } = runCompare({
      baselinePath: args.baseline,
      currentPath: args.current,
      goldenPath: args.golden,
    });
    console.log(markdown);
    return exitCode;
  } catch (e) {
    if (e instanceof CompareError) {
      console.error(`compare: ${e.message}`);
      return 2;
    }
    throw e;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
