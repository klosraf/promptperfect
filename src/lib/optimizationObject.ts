import { jsonSchema } from "ai";

import { CHANGES_DELIMITER, EXPLANATION_DELIMITER } from "@/lib/delimiter";
import type { EditMethod } from "@/lib/structuredChanges";

/**
 * F1 (design C1, docs/DISENO-EXPLORACION-2026-12-03.md): schema-guaranteed
 * form of the optimizer output contract.
 *
 * The text contract in `src/lib/prompts.ts` (three regions split by
 * `splitOptimizedOutput`, change lines parsed by `parseStructuredChanges`,
 * score read by `parsePromptScore`) stays the canonical wire shape for every
 * downstream consumer. This module adds the structured twin: when the
 * provider supports structured outputs, the model answers as an object
 * validated against the schema from `getOptimizationObjectSchema`, and
 * `toContractText` renders that object back into the exact contract text.
 * Providers/models without structured-output support keep using the
 * plain-text path — the route falls back on any failure of the object path.
 *
 * `zod` is not a declared dependency of this app, so the schema is built
 * with the AI SDK's own `jsonSchema` helper instead of adding one.
 */

export type OptimizationMethod = Exclude<EditMethod, "OTHER">;

export interface OptimizationChange {
  method: OptimizationMethod;
  /** Brief reason for the edit (rendered after the quoted spans). */
  description: string;
  /**
   * REPLACE only: the exact original wording, quoted verbatim from the
   * user's prompt. Mirrors `StructuredChange.before`.
   */
  before?: string;
  /**
   * REPLACE: the exact new wording in the improved prompt. ADD: the exact
   * inserted wording. Mirrors `StructuredChange.after`.
   */
  after?: string;
}

export interface OptimizationObject {
  /** Region 1 of the contract: the final improved prompt, nothing else. */
  optimizedPrompt: string;
  /** Region 2: why the improved prompt works (one "- " line per point). */
  explanation: string;
  /** Region 3: one entry per concrete edit vs. the user's original. */
  changes: OptimizationChange[];
  /**
   * Optional self-assessed quality score, integer 1–100 — the same
   * semantics `parsePromptScore` reads from a `---SCORE---NN---` line.
   */
  score?: number;
}

type OptimizationObjectSchema = ReturnType<
  typeof jsonSchema<OptimizationObject>
>;

let cachedSchema: OptimizationObjectSchema | undefined;

/**
 * The schema for `generateObject`. Built lazily on first use (and cached):
 * constructing it at module load would run `jsonSchema` in every context
 * that merely imports this module — including unit tests that mock the
 * `ai` module without a `jsonSchema` export.
 */
export function getOptimizationObjectSchema(): OptimizationObjectSchema {
  cachedSchema ??= jsonSchema<OptimizationObject>({
    type: "object",
    additionalProperties: false,
    properties: {
      optimizedPrompt: {
        type: "string",
        description:
          "Only the final improved prompt: plain text to paste into another LLM. " +
          "Start immediately with substantive content (context, task, constraints). " +
          "Do not prefix it with outline letters like (A) or (B), words like \"Region 1\", " +
          "or meta lines such as \"Optimized prompt:\". Do not include ---EXPLANATION--- " +
          "or ---CHANGES--- inside it, and do not include any ---SCORE--- line inside it. " +
          "It must visibly include three things: constraints/boundaries, the expected " +
          "output shape, and what success looks like.",
      },
      explanation: {
        type: "string",
        description:
          "Why the improved prompt works: 2–5 lines, each line starting with \"- \" " +
          "(hyphen space), e.g. \"- Clarified the goal so …\". Plain professional wording.",
      },
      changes: {
        type: "array",
        description:
          "One entry per concrete edit versus the user's original prompt (2–6 entries). " +
          "Exactly one method per entry — never combine two methods in one entry.",
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            method: {
              type: "string",
              enum: ["ADD", "REPLACE", "DELETE", "EXAMPLE", "STRUCTURE"],
              description:
                "The single edit method: ADD (content inserted), REPLACE (wording swapped), " +
                "DELETE (content removed), EXAMPLE (an example added or enriched), " +
                "STRUCTURE (reorganisation, sections, ordering).",
            },
            description: {
              type: "string",
              description:
                "A brief reason for this edit. It is rendered after the quoted spans, " +
                "following an em dash — do not repeat the quoted spans inside it.",
            },
            before: {
              type: "string",
              description:
                "REPLACE only: the exact original wording, quoted verbatim from the user's " +
                "prompt. Quote exactly as written — the app lets the user revert a change " +
                "only when its quoted span matches word for word — keep it under 12 words, " +
                "and never invent a quote you did not actually change. Omit for other methods.",
            },
            after: {
              type: "string",
              description:
                "For REPLACE: the exact new wording, quoted verbatim as it appears in the " +
                "improved prompt. For ADD: the exact inserted wording, quoted verbatim. " +
                "Keep each quoted span under 12 words and never invent a quote you did not " +
                "actually make. Omit for DELETE, EXAMPLE and STRUCTURE.",
            },
          },
          required: ["method", "description"],
        },
      },
      score: {
        type: "integer",
        minimum: 1,
        maximum: 100,
        description:
          "Optional self-assessed quality score for the improved prompt, an integer " +
          "from 1 to 100. Omit it when unsure; never place a score line inside the " +
          "improved prompt itself.",
      },
    },
    required: ["optimizedPrompt", "explanation", "changes"],
  });
  return cachedSchema;
}

/**
 * Render one change entry as a contract change line — the exact shape
 * `parseStructuredChanges` reads back:
 * `- [REPLACE] «original» → «new» — reason`, `- [ADD] «inserted» — reason`,
 * or `- [METHOD] reason` when the method carries no quoted spans.
 */
export function renderChangeLine(change: OptimizationChange): string {
  const tag = `[${change.method}]`;
  if (change.method === "REPLACE" && change.before && change.after) {
    return `- ${tag} «${change.before}» → «${change.after}» — ${change.description}`;
  }
  if (change.method === "ADD" && change.after) {
    return `- ${tag} «${change.after}» — ${change.description}`;
  }
  return `- ${tag} ${change.description}`;
}

/**
 * Render an optimization object as canonical contract text, byte-compatible
 * with what the text path produces: region 1 (with the optional
 * `---SCORE---NN---` marker at its end, where `stripPromptScoreMarkers`
 * removes it from the user-visible prompt and `parsePromptScore` reads it),
 * then `---EXPLANATION---`, then `---CHANGES---`.
 *
 * A score is only rendered when it is an integer in 1–100 — the exact range
 * `parsePromptScore` accepts; anything else is dropped rather than rendered
 * into a marker the parser would misread.
 */
export function toContractText(obj: OptimizationObject): string {
  let promptRegion = obj.optimizedPrompt.trim();
  if (
    typeof obj.score === "number" &&
    Number.isInteger(obj.score) &&
    obj.score >= 1 &&
    obj.score <= 100
  ) {
    promptRegion = `${promptRegion}\n---SCORE---${obj.score}---`;
  }
  const changeLines = obj.changes.map(renderChangeLine);
  const changesRegion = changeLines.length
    ? `${CHANGES_DELIMITER}\n${changeLines.join("\n")}`
    : CHANGES_DELIMITER;
  return [
    promptRegion,
    `${EXPLANATION_DELIMITER}\n${obj.explanation.trim()}`,
    changesRegion,
  ].join("\n\n");
}
