import { describe, it, expect } from "vitest";
import { buildRepairRequest, detectFailures } from "./repair";
import { getRepairSystemPrompt, getSystemPrompt } from "./prompts";
import { parseMode } from "./apiSchemas";
import type { StructuredChange } from "./structuredChanges";

/** A rewrite that passes every deterministic check: format, constraints,
 *  success and audience cues present, no vague terms, variable preserved. */
const CLEAN_OPTIMIZED =
  "Act as a senior analyst. Summarize {{document}} for new hires who are " +
  "readers of the weekly brief. Output format: a bullet list followed by " +
  "one closing line. Constraints: you must keep it under 200 words, never " +
  "speculate, and only use facts from the document. Success looks like: a " +
  "reader can decide the next step without opening the source.";

const CLEAN_ORIGINAL = "Summarize {{document}} for the team.";

describe("detectFailures — lint", () => {
  it("flags high/medium findings on the optimized text, not low/info ones", () => {
    // No format cue and no constraint cue (both medium); the vague-terms
    // and success findings for this text are low and must NOT be flagged.
    const failures = detectFailures({
      original: "Write about dogs.",
      optimized: "Write something good about dogs.",
      changes: [],
    });
    const lint = failures.filter((f) => f.kind === "lint");
    expect(lint.map((f) => f.detail)).toEqual([
      expect.stringContaining("No output format is specified"),
      expect.stringContaining("No constraints or boundaries are stated"),
    ]);
    expect(failures).toHaveLength(2);
  });
});

describe("detectFailures — dropped variables", () => {
  it("flags a {{variable}} the rewrite dropped, with the token verbatim", () => {
    const failures = detectFailures({
      original: "Translate {{text}} into French for {{audience}}.",
      optimized:
        "Translate the passage into French for {{audience}}. Output format: " +
        "plain paragraphs. Constraints: you must keep every name unchanged. " +
        "Success looks like: a native reader finds it natural.",
      changes: [],
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]?.kind).toBe("dropped-variable");
    expect(failures[0]?.detail).toContain("{{text}}");
  });
});

describe("detectFailures — unmatched spans", () => {
  const optimizedNoVars = CLEAN_OPTIMIZED.replace("{{document}} ", "");

  it("flags a quoted span that does not appear in the optimized text", () => {
    const changes: StructuredChange[] = [
      {
        method: "REPLACE",
        text: "Swapped the wording.",
        before: "old wording",
        after: "brand new wording",
      },
    ];
    const failures = detectFailures({
      original: "Summarize the report.",
      optimized: optimizedNoVars,
      changes,
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]?.kind).toBe("unmatched-span");
    expect(failures[0]?.detail).toContain("«brand new wording»");
    expect(failures[0]?.detail).toContain("«old wording»");
  });

  it("flags a quoted span that appears more than once (ambiguous)", () => {
    const changes: StructuredChange[] = [
      { method: "ADD", text: "Added a list.", after: "bullet list" },
    ];
    const failures = detectFailures({
      original: "List the owners.",
      optimized:
        "Output format: a bullet list of findings. Constraints: you must " +
        "also give a bullet list of owners. Success looks like: a reader " +
        "can act on it.",
      changes,
    });
    expect(failures).toHaveLength(1);
    expect(failures[0]?.kind).toBe("unmatched-span");
    expect(failures[0]?.detail).toContain("more than once");
  });

  it("does not flag unquoted or descriptive changes", () => {
    const changes: StructuredChange[] = [
      { method: "REPLACE", text: "Swapped things around." },
      { method: "DELETE", text: "Removed a redundant line." },
      { method: "STRUCTURE", text: "Reorganised into sections." },
    ];
    const failures = detectFailures({
      original: "Summarize the report.",
      optimized: optimizedNoVars,
      changes,
    });
    expect(failures).toEqual([]);
  });
});

describe("detectFailures — clean results", () => {
  it("returns no failures for a compliant rewrite with matching spans", () => {
    const changes: StructuredChange[] = [
      { method: "ADD", text: "Added the output shape.", after: "a bullet list" },
      {
        method: "REPLACE",
        text: "Sharpened the ending.",
        before: "the report",
        after: "one closing line",
      },
    ];
    expect(
      detectFailures({
        original: CLEAN_ORIGINAL,
        optimized: CLEAN_OPTIMIZED,
        changes,
      }),
    ).toEqual([]);
  });

  it("returns no failures when there is no result yet", () => {
    expect(
      detectFailures({ original: "anything", optimized: "  ", changes: [] }),
    ).toEqual([]);
  });
});

describe("buildRepairRequest", () => {
  const failures = [
    { kind: "lint" as const, detail: "DETAIL-ONE: no output format." },
    {
      kind: "dropped-variable" as const,
      detail: "DETAIL-TWO: restore {{text}} verbatim.",
    },
  ];

  it("embeds the original, the optimized text and every failure verbatim", () => {
    const { prompt } = buildRepairRequest({
      original: "ORIGINAL-TEXT",
      optimized: "OPTIMIZED-TEXT",
      failures,
    });
    expect(prompt).toContain("ORIGINAL-TEXT");
    expect(prompt).toContain("OPTIMIZED-TEXT");
    expect(prompt).toContain("DETAIL-ONE: no output format.");
    expect(prompt).toContain("DETAIL-TWO: restore {{text}} verbatim.");
  });

  it("uses the repair meta-prompt, which demands the output contract", () => {
    const { system } = buildRepairRequest({
      original: "o",
      optimized: "p",
      failures,
    });
    expect(system).toBe(getRepairSystemPrompt());
    expect(system).toContain("TARGETED REPAIR");
    expect(system).toContain("---EXPLANATION---");
    expect(system).toContain("---CHANGES---");
    // The wire protocol selects this same string server-side via the mode.
    expect(getSystemPrompt("repair")).toBe(system);
    expect(parseMode("repair")).toBe("repair");
  });

  it("throws when there is nothing to repair", () => {
    expect(() =>
      buildRepairRequest({ original: "o", optimized: "p", failures: [] }),
    ).toThrow("at least one failure");
  });
});
