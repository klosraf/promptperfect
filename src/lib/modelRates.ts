/**
 * Dated BYOK model rate table + run-cost estimation (F6 / C7).
 *
 * The rates below are the providers' published list prices (USD per 1M
 * tokens, standard tier, short context) as of MODEL_RATES_AS_OF. They
 * are ESTIMATES ONLY: token counts come from the local ~4 chars/token
 * heuristic (`estimateTokens`), never from the provider, and the user's
 * provider bill is the only authoritative figure.
 *
 * Users can override any rate (Settings → "Model rates"); overrides are
 * stored in this browser's localStorage under RATE_OVERRIDES_STORAGE_KEY
 * and always win over the table below.
 *
 * A model with no grounded published price maps to `null` — callers show
 * no estimate rather than a guessed number.
 */

import { DEFAULT_MODEL_IDS } from '@/lib/modelCatalog';
import { estimateTokens } from '@/lib/promptAnalysis';
import type { Provider } from '@/lib/types';

export interface ModelRate {
  /** USD per 1M input tokens. */
  inputPerM: number;
  /** USD per 1M output tokens. */
  outputPerM: number;
}

/** User overrides keyed by model id. */
export type RateOverrides = Record<string, ModelRate>;

/** Date the table below was last verified against published prices. */
export const MODEL_RATES_AS_OF = '2026-12-03';

export const RATE_OVERRIDES_STORAGE_KEY = 'pp-model-rates';
export const RATE_OVERRIDES_CHANGED_EVENT = 'pp-model-rates-changed';

/**
 * Published list prices per 1M tokens (USD), standard tier:
 *  - gemini-3.5-flash: $1.50 in / $9.00 out (Google price sheet, May 2026)
 *  - gpt-6-astra: $10.00 in / $50.00 out (OpenAI price sheet, Sep 2026;
 *    requests over 272K input tokens reprice higher — not modelled here)
 *  - claude-3-5-haiku-latest: $0.80 in / $4.00 out (Anthropic list price)
 * Keyed by model id; absence means "no grounded price — no estimate".
 */
export const DEFAULT_MODEL_RATES: Readonly<Record<string, ModelRate | null>> = {
  'gemini-3.5-flash': { inputPerM: 1.5, outputPerM: 9 },
  'gpt-6-astra': { inputPerM: 10, outputPerM: 50 },
  'claude-3-5-haiku-latest': { inputPerM: 0.8, outputPerM: 4 },
};

function normalizeModelId(modelId: string): string {
  return modelId.trim().toLowerCase();
}

function isValidRate(v: unknown): v is ModelRate {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return (
    typeof r.inputPerM === 'number' &&
    Number.isFinite(r.inputPerM) &&
    r.inputPerM >= 0 &&
    typeof r.outputPerM === 'number' &&
    Number.isFinite(r.outputPerM) &&
    r.outputPerM >= 0
  );
}

/** The built-in table rate for a model, or null when unpriced. */
export function getDefaultRate(modelId: string): ModelRate | null {
  return DEFAULT_MODEL_RATES[normalizeModelId(modelId)] ?? null;
}

/** Effective rate for a model: a valid user override wins over the table. */
export function getEffectiveRate(
  modelId: string,
  overrides?: RateOverrides,
): ModelRate | null {
  const key = normalizeModelId(modelId);
  const override = overrides?.[key];
  if (isValidRate(override)) {
    return { inputPerM: override.inputPerM, outputPerM: override.outputPerM };
  }
  return getDefaultRate(key);
}

export interface CostEstimate {
  inputTokens: number;
  outputTokens: number;
  estimatedInputCost: number;
  estimatedOutputCost: number;
  estimatedTotal: number;
  /** The rate that produced this estimate (override or table). */
  rate: ModelRate;
}

/** Cost of a token pair at the model's effective rate, or null if unpriced. */
export function estimateCostForTokens(args: {
  provider?: Provider;
  modelId?: string;
  inputTokens: number;
  outputTokens: number;
  overrides?: RateOverrides;
}): CostEstimate | null {
  const modelId =
    (args.modelId ?? '').trim() ||
    (args.provider ? DEFAULT_MODEL_IDS[args.provider] : '');
  if (!modelId) return null;
  const rate = getEffectiveRate(modelId, args.overrides);
  if (!rate) return null;
  const estimatedInputCost = (args.inputTokens * rate.inputPerM) / 1_000_000;
  const estimatedOutputCost = (args.outputTokens * rate.outputPerM) / 1_000_000;
  return {
    inputTokens: args.inputTokens,
    outputTokens: args.outputTokens,
    estimatedInputCost,
    estimatedOutputCost,
    estimatedTotal: estimatedInputCost + estimatedOutputCost,
    rate,
  };
}

/**
 * Pre-run output assumption: an optimize run returns the rewritten prompt
 * plus an explanation and a change list, which together run longer than
 * the input draft — assumed ≈ 1.5× the input token count. This is an
 * assumption (stated in the UI tooltip), not a measurement; callers may
 * pass `expectedOutputTokens` to override it.
 */
export const OUTPUT_TOKEN_FACTOR = 1.5;

/** Pre-run estimate for optimizing `inputText` with the given provider/model. */
export function estimateRunCost(args: {
  provider: Provider;
  modelId?: string;
  inputText: string;
  expectedOutputTokens?: number;
  overrides?: RateOverrides;
}): CostEstimate | null {
  const inputTokens = estimateTokens(args.inputText);
  const outputTokens =
    args.expectedOutputTokens ??
    Math.ceil(inputTokens * OUTPUT_TOKEN_FACTOR);
  return estimateCostForTokens({
    provider: args.provider,
    modelId: args.modelId,
    inputTokens,
    outputTokens,
    overrides: args.overrides,
  });
}

/** Read the user's rate overrides from localStorage ({} when none/invalid). */
export function loadRateOverrides(): RateOverrides {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(RATE_OVERRIDES_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return {};
    const out: RateOverrides = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (isValidRate(v)) {
        out[normalizeModelId(k)] = {
          inputPerM: v.inputPerM,
          outputPerM: v.outputPerM,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

/** Persist rate overrides (invalid entries are dropped) and notify listeners. */
export function saveRateOverrides(overrides: RateOverrides): void {
  if (typeof window === 'undefined') return;
  try {
    const clean: RateOverrides = {};
    for (const [k, v] of Object.entries(overrides)) {
      if (isValidRate(v)) {
        clean[normalizeModelId(k)] = {
          inputPerM: v.inputPerM,
          outputPerM: v.outputPerM,
        };
      }
    }
    localStorage.setItem(RATE_OVERRIDES_STORAGE_KEY, JSON.stringify(clean));
    window.dispatchEvent(new Event(RATE_OVERRIDES_CHANGED_EVENT));
  } catch {
    // swallow: quota / private mode — estimates fall back to the table
  }
}

/** Remove all rate overrides, restoring the built-in table. */
export function clearRateOverrides(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(RATE_OVERRIDES_STORAGE_KEY);
    window.dispatchEvent(new Event(RATE_OVERRIDES_CHANGED_EVENT));
  } catch {
    // swallow: nothing to clear if storage is unavailable
  }
}

/** Shared USD formatting for every estimate surface in the app. */
export function formatUsdEstimate(value: number): string {
  return `$${value < 0.01 ? value.toFixed(4) : value.toFixed(2)}`;
}
