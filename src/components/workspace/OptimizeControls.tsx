'use client';

import { useMemo } from 'react';
import type { OptimizationMode, Provider } from '@/lib/types';
import { AppModeSelector } from '@/components/AppModeSelector';
import { DemoTokenBar } from '@/components/DemoTokenBar';
import { ProjectLinker } from '@/components/ProjectLinker';
import {
  MODEL_RATES_AS_OF,
  OUTPUT_TOKEN_FACTOR,
  estimateRunCost,
  formatUsdEstimate,
} from '@/lib/modelRates';
import { useRateOverrides } from '@/lib/client/useRateOverrides';

export interface OptimizeControlsProps {
  selectedMode: OptimizationMode;
  onModeChange: (m: OptimizationMode) => void;
  disabled: boolean;
  canOptimize: boolean;
  isLoading: boolean;
  onOptimize: () => void;
  onDigest: (digest: string) => void;
  guestUsageVersion: number;
  isAuthenticated: boolean;
  /** Composer text + active provider, for the pre-run cost estimate (F6). */
  inputText?: string;
  provider?: Provider;
}

/**
 * Mode selector + Optimize button + project linker + guest quota bar below
 * the workspace textareas. Extracted from `src/app/app/page.tsx` — markup
 * preserved verbatim.
 */
export function OptimizeControls({
  selectedMode,
  onModeChange,
  disabled,
  canOptimize,
  isLoading,
  onOptimize,
  onDigest,
  guestUsageVersion,
  isAuthenticated,
  inputText,
  provider,
}: OptimizeControlsProps) {
  const rateOverrides = useRateOverrides();
  const estimate = useMemo(
    () =>
      provider
        ? estimateRunCost({
            provider,
            inputText: inputText ?? '',
            overrides: rateOverrides,
          })
        : null,
    [provider, inputText, rateOverrides],
  );
  const showEstimate = estimate !== null && estimate.inputTokens > 0;
  return (
    <div className="shrink-0 px-6 py-5">
      <div className="mx-auto flex w-full max-w-4xl flex-col items-center">
        <span className="mb-3 text-center text-[11px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
          Mode
        </span>
        <div className="flex w-full justify-center">
          <AppModeSelector
            variant="optimizer"
            value={selectedMode}
            onChange={onModeChange}
            disabled={disabled}
          />
        </div>
        <button
          type="button"
          onClick={onOptimize}
          disabled={!canOptimize || disabled}
          className="mt-4 flex h-12 w-full max-w-[300px] cursor-pointer items-center justify-center rounded-[12px] border-none cta-gradient text-[15px] font-semibold text-white transition-opacity duration-200 ease-out hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isLoading ? 'Optimizing…' : 'Optimize'}
        </button>
        {showEstimate && (
          <p
            className="mt-3 text-center text-[12px] text-muted-foreground"
            title={`Estimate only — input tokens are counted locally (~4 chars/token) and output is assumed ≈${OUTPUT_TOKEN_FACTOR}× the input. Rates are published list prices as of ${MODEL_RATES_AS_OF}; you can override them in Settings → Model rates. Your provider's bill is authoritative.`}
          >
            Est. ~{formatUsdEstimate(estimate.estimatedTotal)} · ~
            {estimate.inputTokens} tokens in
          </p>
        )}
        <div className="mt-3">
          <ProjectLinker
            onDigest={onDigest}
            disabled={disabled}
          />
        </div>
        <DemoTokenBar
          key={guestUsageVersion}
          isAuthenticated={isAuthenticated}
        />
      </div>
    </div>
  );
}
