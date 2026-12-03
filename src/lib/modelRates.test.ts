import { describe, it, expect, beforeEach } from 'vitest';
import {
  MODEL_RATES_AS_OF,
  RATE_OVERRIDES_STORAGE_KEY,
  clearRateOverrides,
  estimateCostForTokens,
  estimateRunCost,
  formatUsdEstimate,
  getDefaultRate,
  getEffectiveRate,
  loadRateOverrides,
  saveRateOverrides,
} from './modelRates';

describe('DEFAULT_MODEL_RATES via getDefaultRate', () => {
  it('prices the three default models at their published list rates', () => {
    expect(getDefaultRate('gemini-3.5-flash')).toEqual({
      inputPerM: 1.5,
      outputPerM: 9,
    });
    expect(getDefaultRate('gpt-6-astra')).toEqual({
      inputPerM: 10,
      outputPerM: 50,
    });
    expect(getDefaultRate('claude-3-5-haiku-latest')).toEqual({
      inputPerM: 0.8,
      outputPerM: 4,
    });
  });

  it('normalizes case and whitespace, and returns null for unknown models', () => {
    expect(getDefaultRate(' GPT-6-ASTRA ')).toEqual({
      inputPerM: 10,
      outputPerM: 50,
    });
    expect(getDefaultRate('no-such-model')).toBeNull();
  });

  it('exposes the verification date of the table', () => {
    expect(MODEL_RATES_AS_OF).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('estimateCostForTokens', () => {
  it('computes exact costs on fixed numbers', () => {
    const est = estimateCostForTokens({
      modelId: 'gpt-6-astra',
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(est).not.toBeNull();
    expect(est?.estimatedInputCost).toBe(10);
    expect(est?.estimatedOutputCost).toBe(50);
    expect(est?.estimatedTotal).toBe(60);
    expect(est?.rate).toEqual({ inputPerM: 10, outputPerM: 50 });
  });

  it('defaults the model from the provider when modelId is omitted', () => {
    const est = estimateCostForTokens({
      provider: 'gemini',
      inputTokens: 1000,
      outputTokens: 1000,
    });
    // (1000 × $1.50 + 1000 × $9.00) / 1M
    expect(est?.estimatedTotal).toBeCloseTo(0.0105, 10);
  });

  it('returns null for an unpriced model instead of guessing', () => {
    expect(
      estimateCostForTokens({
        modelId: 'mystery-model-9000',
        inputTokens: 500,
        outputTokens: 500,
      }),
    ).toBeNull();
    expect(
      estimateCostForTokens({ inputTokens: 500, outputTokens: 500 }),
    ).toBeNull();
  });

  it('lets a user override win over the table', () => {
    const est = estimateCostForTokens({
      modelId: 'gpt-6-astra',
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
      overrides: { 'gpt-6-astra': { inputPerM: 2, outputPerM: 4 } },
    });
    expect(est?.estimatedTotal).toBe(6);
    expect(est?.rate).toEqual({ inputPerM: 2, outputPerM: 4 });
  });

  it('ignores an invalid override and falls back to the table', () => {
    const est = estimateCostForTokens({
      modelId: 'gpt-6-astra',
      inputTokens: 1_000_000,
      outputTokens: 0,
      overrides: {
        'gpt-6-astra': { inputPerM: -1, outputPerM: 50 },
      },
    });
    expect(est?.estimatedTotal).toBe(10);
  });
});

describe('estimateRunCost', () => {
  it('estimates input tokens locally and assumes output ≈ 1.5× input', () => {
    // 400 chars → 100 input tokens (chars/4); assumed 150 output tokens.
    const est = estimateRunCost({
      provider: 'openai',
      inputText: 'x'.repeat(400),
    });
    expect(est?.inputTokens).toBe(100);
    expect(est?.outputTokens).toBe(150);
    // (100 × $10 + 150 × $50) / 1M
    expect(est?.estimatedTotal).toBeCloseTo(0.0085, 10);
  });

  it('respects an explicit expectedOutputTokens', () => {
    const est = estimateRunCost({
      provider: 'anthropic',
      inputText: 'x'.repeat(400),
      expectedOutputTokens: 1000,
    });
    expect(est?.outputTokens).toBe(1000);
    // (100 × $0.80 + 1000 × $4.00) / 1M
    expect(est?.estimatedTotal).toBeCloseTo(0.00408, 10);
  });

  it('returns null when the model has no grounded price', () => {
    expect(
      estimateRunCost({
        provider: 'openai',
        modelId: 'unpriced-prototype',
        inputText: 'hello',
      }),
    ).toBeNull();
  });
});

describe('rate overrides storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips overrides through localStorage with normalized keys', () => {
    saveRateOverrides({ 'GPT-6-Astra': { inputPerM: 3, outputPerM: 6 } });
    expect(loadRateOverrides()).toEqual({
      'gpt-6-astra': { inputPerM: 3, outputPerM: 6 },
    });
    expect(getEffectiveRate('gpt-6-astra', loadRateOverrides())).toEqual({
      inputPerM: 3,
      outputPerM: 6,
    });
  });

  it('drops invalid entries on save and on load', () => {
    saveRateOverrides({
      'gpt-6-astra': { inputPerM: -5, outputPerM: 50 },
      'gemini-3.5-flash': { inputPerM: 2, outputPerM: 3 },
    });
    expect(loadRateOverrides()).toEqual({
      'gemini-3.5-flash': { inputPerM: 2, outputPerM: 3 },
    });
    localStorage.setItem(
      RATE_OVERRIDES_STORAGE_KEY,
      JSON.stringify({ 'gpt-6-astra': { inputPerM: 'ten', outputPerM: 50 } }),
    );
    expect(loadRateOverrides()).toEqual({});
  });

  it('clearRateOverrides removes the stored overrides', () => {
    saveRateOverrides({ 'gpt-6-astra': { inputPerM: 3, outputPerM: 6 } });
    clearRateOverrides();
    expect(localStorage.getItem(RATE_OVERRIDES_STORAGE_KEY)).toBeNull();
    expect(loadRateOverrides()).toEqual({});
  });
});

describe('formatUsdEstimate', () => {
  it('uses 4 decimals for sub-cent amounts and 2 above', () => {
    expect(formatUsdEstimate(0.0085)).toBe('$0.0085');
    expect(formatUsdEstimate(0.5)).toBe('$0.50');
    expect(formatUsdEstimate(12)).toBe('$12.00');
  });
});
