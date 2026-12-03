/**
 * Reflective repair pass (F4, design C5 — GEPA-style reflection).
 *
 * The optimizer's own deterministic checks can flag concrete defects in a
 * result it just produced: lint findings on the improved text, {{variables}}
 * the rewrite dropped, and change-list spans that do not match the improved
 * prompt word for word. `detectFailures` collects those failures;
 * `buildRepairRequest` turns them into ONE repair call whose meta-prompt
 * (getRepairSystemPrompt in prompts.ts, selected server-side by the
 * `repair` mode) instructs a targeted fix of exactly those failures —
 * never a fresh rewrite, so what already worked survives.
 *
 * Pure and deterministic: no I/O, no model call. The workspace re-derives
 * failures from whatever result is on screen, so after a repair the button
 * simply reflects the new result — there is no auto-loop.
 */
import { analyzePrompt, extractVariables } from "./promptAnalysis";
import { checkRevertible } from "./applyChanges";
import { getRepairSystemPrompt } from "./prompts";
import type { StructuredChange } from "./structuredChanges";

export type FailureKind = "lint" | "dropped-variable" | "unmatched-span";

export interface Failure {
  kind: FailureKind;
  /**
   * Self-contained statement of the defect, with the offending span or
   * variable quoted verbatim. This text is fed to the repair model as-is,
   * so it must read as a fact the model can act on, not a UI label.
   */
  detail: string;
}

/**
 * The analyzer's severity ladder is high > medium > low > info. "Warning or
 * above" maps to high + medium: those findings describe a real defect (too
 * short to execute, no output format, no constraints, heavy vagueness).
 * Low findings are style suggestions and the info finding is a notice —
 * neither justifies spending a model call.
 */
const FLAGGED_LINT_SEVERITIES: ReadonlySet<string> = new Set(["high", "medium"]);

export function detectFailures(args: {
  original: string;
  optimized: string;
  changes: StructuredChange[];
}): Failure[] {
  const { original, optimized, changes } = args;
  if (!optimized.trim()) return [];
  const failures: Failure[] = [];

  // (a) Lint findings on the OPTIMIZED text — the analyzer runs on what the
  // model produced, not on the user's draft.
  for (const finding of analyzePrompt(optimized).findings) {
    if (FLAGGED_LINT_SEVERITIES.has(finding.severity)) {
      failures.push({ kind: "lint", detail: finding.message });
    }
  }

  // (b) {{variables}} present in the original but missing in the optimized
  // text: a rewrite that silently drops a template slot breaks the prompt's
  // contract with its user.
  const optimizedVars = new Set(extractVariables(optimized));
  for (const name of extractVariables(original)) {
    if (!optimizedVars.has(name)) {
      failures.push({
        kind: "dropped-variable",
        detail:
          `The variable {{${name}}} appears in the original prompt but is missing ` +
          `from the improved prompt — restore the exact token {{${name}}} where it belongs.`,
      });
    }
  }

  // (c) Quoted change spans that do not match the improved prompt exactly
  // once. checkRevertible is the single source of truth for span matching;
  // only its "not-found" / "ambiguous" verdicts on a change that DID quote
  // spans are failures. "no-spans" (the model quoted nothing — display-only
  // by design) and "method" (DELETE / EXAMPLE / STRUCTURE are descriptive)
  // are not defects of the improved text and are never flagged.
  changes.forEach((change, index) => {
    const check = checkRevertible(change, optimized);
    if (check.ok || check.reason === "no-spans" || check.reason === "method") {
      return;
    }
    const where =
      check.reason === "not-found"
        ? "does not appear in the improved prompt at all"
        : "appears more than once in the improved prompt, so it is ambiguous";
    failures.push({
      kind: "unmatched-span",
      detail:
        `Change ${index + 1} ([${change.method}]) quotes the new wording «${change.after ?? ""}»` +
        (change.before ? ` as a replacement for «${change.before}»` : "") +
        `, but that wording ${where}. Make the improved prompt and the change ` +
          `list agree, quoting the wording actually present verbatim.`,
    });
  });

  return failures;
}

export interface RepairRequest {
  system: string;
  prompt: string;
}

/**
 * Build the single repair call. `system` is getRepairSystemPrompt() — the
 * same string the API routes select for mode "repair" — and the user prompt
 * embeds the original, the current improved prompt, and every failure
 * verbatim, so the model repairs from the failure text itself.
 *
 * Throws on an empty failure list: a repair with nothing to fix is a caller
 * bug, and failing loud beats spending a model call on it.
 */
export function buildRepairRequest(args: {
  original: string;
  optimized: string;
  failures: Failure[];
}): RepairRequest {
  const { original, optimized, failures } = args;
  if (failures.length === 0) {
    throw new Error("buildRepairRequest requires at least one failure");
  }
  const failureList = failures
    .map((f, i) => `${i + 1}. [${f.kind}] ${f.detail}`)
    .join("\n");
  const prompt = [
    "Repair the improved prompt below. Fix ONLY the listed failures — keep every other sentence verbatim wherever possible.",
    "",
    "ORIGINAL PROMPT (the user's draft; reference for intent, and for any variables or spans that must be restored):",
    original,
    "",
    "CURRENT IMPROVED PROMPT (repair this text):",
    optimized,
    "",
    `FAILURES TO FIX (${failures.length}):`,
    failureList,
  ].join("\n");
  return { system: getRepairSystemPrompt(), prompt };
}
