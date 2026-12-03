import { describe, expect, it } from "vitest";

import { splitOptimizedOutput } from "@/lib/delimiter";
import { parsePromptScore } from "@/lib/optimization-logs";
import {
  renderChangeLine,
  toContractText,
  type OptimizationObject,
} from "@/lib/optimizationObject";
import { parseStructuredChanges } from "@/lib/structuredChanges";

/**
 * Round-trip guarantee for F1: an object rendered by `toContractText` must
 * come back through the REAL contract parsers (`splitOptimizedOutput`,
 * `parseStructuredChanges`, `parsePromptScore`) with every field intact —
 * that is what lets the structured-output path feed the existing pipeline
 * unchanged.
 */
describe("optimizationObject round-trip", () => {
  it("round-trips a full object: prompt, explanation, spanned changes, score", () => {
    const obj: OptimizationObject = {
      optimizedPrompt:
        "You are a senior technical writer. Summarise the quarterly platform incident report for an engineering audience.\nConstraints: keep it under 400 words; cite the report section for every claim.\nSuccess looks like: a reader can decide whether to escalate without opening the report.",
      explanation:
        "- Named the audience and its assumed knowledge, so the model stops over-explaining.\n- Added a hard word budget, which was the real failure mode.\n- Defined success explicitly, so the summary is checkable.",
      changes: [
        {
          method: "REPLACE",
          description: "Sharpened the audience definition.",
          before: "summarise the report",
          after: "Summarise the quarterly platform incident report",
        },
        {
          method: "ADD",
          description: "Inserted a word constraint.",
          after: "keep it under 400 words",
        },
        {
          method: "STRUCTURE",
          description: "Split the prompt into task, constraints and success sections.",
        },
        {
          method: "DELETE",
          description: "Removed the duplicated closing request.",
        },
      ],
      score: 85,
    };

    const text = toContractText(obj);
    const split = splitOptimizedOutput(text);

    expect(split.optimizedText).toBe(obj.optimizedPrompt);
    expect(split.explanation).toBe(obj.explanation);
    expect(parsePromptScore(text)).toBe(85);
    expect(split.changes).toBe(obj.changes.map(renderChangeLine).join("\n"));

    const parsed = parseStructuredChanges(split.changes);
    expect(parsed).toHaveLength(4);

    expect(parsed[0]?.method).toBe("REPLACE");
    expect(parsed[0]?.before).toBe("summarise the report");
    expect(parsed[0]?.after).toBe(
      "Summarise the quarterly platform incident report",
    );
    expect(parsed[0]?.text).toBe(
      "«summarise the report» → «Summarise the quarterly platform incident report» — Sharpened the audience definition.",
    );

    expect(parsed[1]?.method).toBe("ADD");
    expect(parsed[1]?.before).toBeUndefined();
    expect(parsed[1]?.after).toBe("keep it under 400 words");
    expect(parsed[1]?.text).toBe(
      "«keep it under 400 words» — Inserted a word constraint.",
    );

    expect(parsed[2]?.method).toBe("STRUCTURE");
    expect(parsed[2]?.before).toBeUndefined();
    expect(parsed[2]?.after).toBeUndefined();
    expect(parsed[2]?.text).toBe(
      "Split the prompt into task, constraints and success sections.",
    );

    expect(parsed[3]?.method).toBe("DELETE");
    expect(parsed[3]?.before).toBeUndefined();
    expect(parsed[3]?.after).toBeUndefined();
    expect(parsed[3]?.text).toBe("Removed the duplicated closing request.");
  });

  it("round-trips changes without quoted spans", () => {
    const obj: OptimizationObject = {
      optimizedPrompt: "Write a haiku about autumn leaves falling.",
      explanation: "- Pinned the subject so the poem stops drifting.",
      changes: [
        { method: "ADD", description: "Named the subject explicitly." },
        { method: "EXAMPLE", description: "Added a model haiku to imitate." },
        {
          method: "REPLACE",
          description: "Swapped the vague season wording for autumn.",
        },
      ],
    };

    const text = toContractText(obj);
    const split = splitOptimizedOutput(text);

    expect(split.optimizedText).toBe(obj.optimizedPrompt);
    expect(split.explanation).toBe(obj.explanation);
    expect(parsePromptScore(text)).toBeNull();

    const parsed = parseStructuredChanges(split.changes);
    expect(parsed).toHaveLength(3);
    for (const [i, change] of obj.changes.entries()) {
      expect(parsed[i]?.method).toBe(change.method);
      expect(parsed[i]?.text).toBe(change.description);
      expect(parsed[i]?.before).toBeUndefined();
      expect(parsed[i]?.after).toBeUndefined();
    }
  });

  it("round-trips an empty change list and no score", () => {
    const obj: OptimizationObject = {
      optimizedPrompt: "Explain photosynthesis to a ten-year-old.",
      explanation: "- Kept the original wording; it was already precise.",
      changes: [],
    };

    const text = toContractText(obj);
    const split = splitOptimizedOutput(text);

    expect(split.optimizedText).toBe(obj.optimizedPrompt);
    expect(split.explanation).toBe(obj.explanation);
    expect(split.changes).toBe("");
    expect(parseStructuredChanges(split.changes)).toEqual([]);
    expect(parsePromptScore(text)).toBeNull();
  });

  it("drops an out-of-range or non-integer score instead of rendering it", () => {
    const base: OptimizationObject = {
      optimizedPrompt: "Draft a release note.",
      explanation: "- Tightened the ask.",
      changes: [{ method: "ADD", description: "Named the audience." }],
    };

    expect(parsePromptScore(toContractText({ ...base, score: 0 }))).toBeNull();
    expect(parsePromptScore(toContractText({ ...base, score: 101 }))).toBeNull();
    expect(parsePromptScore(toContractText({ ...base, score: 85.5 }))).toBeNull();
    expect(parsePromptScore(toContractText({ ...base, score: 100 }))).toBe(100);
    expect(parsePromptScore(toContractText({ ...base, score: 1 }))).toBe(1);
  });
});
