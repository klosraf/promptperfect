'use client';

import { Wrench } from 'lucide-react';
import type { Failure } from '@/lib/repair';

export interface RepairActionsProps {
  /** Failures detected in the current result; empty hides the panel. */
  failures: Failure[];
  isRepairing: boolean;
  disabled?: boolean;
  error?: string | null;
  onRepair: () => void;
}

const MAX_LISTED = 6;

/**
 * Reflective repair affordance (F4): when the deterministic checks flag
 * concrete defects in the result on screen, offer ONE targeted repair call
 * that fixes exactly those failures. Pure render — detection lives in
 * `detectFailures` (lib/repair), the call in the workspace runner; after a
 * repair the failures are re-derived from the new result, so this panel
 * never loops on its own.
 */
export function RepairActions({
  failures,
  isRepairing,
  disabled,
  error,
  onRepair,
}: RepairActionsProps) {
  if (failures.length === 0) return null;
  const shown = failures.slice(0, MAX_LISTED);
  const extra = failures.length - shown.length;
  return (
    <div className="mt-4 rounded-[12px] border border-border bg-popover px-5 py-4">
      <div className="flex w-full flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-[13px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
          <Wrench className="h-4 w-4 text-accent-text" aria-hidden />
          Flagged issues
          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-foreground">
            {failures.length}
          </span>
        </span>
        <button
          type="button"
          onClick={onRepair}
          disabled={disabled || isRepairing}
          className="rounded-lg border border-border px-3 py-1 text-[12px] text-foreground transition hover:border-accent/50 disabled:opacity-40"
        >
          {isRepairing
            ? 'Repairing…'
            : `Repair flagged issues (${failures.length})`}
        </button>
      </div>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-[13px] text-muted-foreground">
        {shown.map((f, i) => (
          <li key={i}>{f.detail}</li>
        ))}
      </ul>
      {extra > 0 && (
        <p className="mt-1 text-[13px] text-muted-foreground">
          …and {extra} more.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
