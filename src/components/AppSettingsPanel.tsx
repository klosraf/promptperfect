'use client';

import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Provider } from '@/lib/types';
import {
  writeEnginePrefs,
  loadApiKey,
  API_KEY_STORAGE_KEY,
} from '@/lib/client/enginePrefsStorage';
import {
  DEFAULT_MODEL_IDS,
  PROVIDER_LABELS,
  PROVIDERS,
} from '@/lib/modelCatalog';
import {
  MODEL_RATES_AS_OF,
  clearRateOverrides,
  getDefaultRate,
  getEffectiveRate,
  loadRateOverrides,
  saveRateOverrides,
  type RateOverrides,
} from '@/lib/modelRates';

// EGM E3: labels, default model ids and the BYOK storage key were
// duplicated here (with stale values: "Gemini 2.0 Flash",
// "GPT-4o-mini", a pinned Anthropic snapshot). They now come from the
// single catalog and the shared engine-prefs storage module.
const STORAGE_KEY = API_KEY_STORAGE_KEY;
const loadStoredKey = loadApiKey;

// F6: rate-editor drafts, keyed by model id. Values are the effective
// rates (user override when present, else the dated table in modelRates).
type RateDraft = { input: string; output: string };

function buildRateDrafts(): Record<string, RateDraft> {
  const overrides = loadRateOverrides();
  const drafts: Record<string, RateDraft> = {};
  for (const p of PROVIDERS) {
    const modelId = DEFAULT_MODEL_IDS[p];
    const rate = getEffectiveRate(modelId, overrides);
    drafts[modelId] = {
      input: rate ? String(rate.inputPerM) : '',
      output: rate ? String(rate.outputPerM) : '',
    };
  }
  return drafts;
}

interface AppSettingsPanelProps {
  open: boolean;
  onClose: () => void;
  provider: Provider;
  onProviderChange: (p: Provider) => void;
  apiKey: string;
  onApiKeyChange: (key: string) => void;
  onSaveSuccess: () => void;
}

export function AppSettingsPanel({
  open,
  onClose,
  provider,
  onProviderChange,
  apiKey,
  onApiKeyChange,
  onSaveSuccess,
}: AppSettingsPanelProps) {
  const [localProvider, setLocalProvider] = useState<Provider>(provider);
  const [localKey, setLocalKey] = useState(() => apiKey || loadStoredKey(provider));
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyState, setVerifyState] = useState<'idle' | 'valid' | 'invalid'>('idle');
  const [saveError, setSaveError] = useState('');
  const [rateDrafts, setRateDrafts] = useState<Record<string, RateDraft>>(
    buildRateDrafts,
  );
  const [ratesSaved, setRatesSaved] = useState(false);
  const [ratesError, setRatesError] = useState('');

  // EGM E4: the panel mirrors the parent's provider/key whenever the
  // dialog opens or the parent changes them — state that tracks props,
  // adjusted during render per the React docs (no effect). The key is
  // primitive (open | provider | apiKey) so the reset terminates, and
  // typing in the input never touches it: localKey/localProvider are
  // the working state while the panel is open.
  const syncKey = `${open ? '1' : '0'}|${provider}|${apiKey}`;
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);
  if (syncKey !== prevSyncKey) {
    setPrevSyncKey(syncKey);
    if (open) {
      setLocalProvider(provider);
      setLocalKey(apiKey || loadStoredKey(provider));
      setVerifyState('idle');
      setSaveError('');
      setRateDrafts(buildRateDrafts());
      setRatesSaved(false);
      setRatesError('');
    }
  }

  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  // F11 (WCAG 2.4.11 — the F10 acta's declared FAIL for this sheet): the
  // panel is a fixed overlay above a backdrop, so focus is managed exactly
  // like the shared Modal — move focus into the sheet on open, keep Tab
  // cycling inside while it is open, close on Escape, and restore focus to
  // the element that opened it on close.
  useEffect(() => {
    if (!open) return;
    const previouslyFocused =
      typeof document !== 'undefined'
        ? (document.activeElement as HTMLElement | null)
        : null;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
      if (e.key === 'Tab') {
        // Focus trap (EGM E4 / WCAG 2.4.3): keep Tab cycling inside
        // the sheet instead of leaking to the page behind the backdrop.
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = panel.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabIndex]:not([tabIndex="-1"])',
        );
        if (focusables.length === 0) {
          e.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) {
          e.preventDefault();
          return;
        }
        const active = document.activeElement as HTMLElement | null;
        if (e.shiftKey && (active === first || active === panel)) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && active === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);

    // Move focus into the sheet so keyboard/screen-reader users land inside.
    panelRef.current?.focus({ preventScroll: true });

    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previouslyFocused?.focus?.({ preventScroll: true });
    };
  }, [open]);

  const handleVerifyKey = async () => {
    if (localProvider === 'gemini' || !localKey.trim()) return;
    setVerifying(true);
    try {
      const res = await fetch('/api/verify-key', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          provider: localProvider,
          apiKey: localKey.trim(),
        }),
      });
      const data = (await res.json().catch(() => null)) as
        | { ok?: boolean }
        | null;
      setVerifyState(res.ok && data?.ok ? 'valid' : 'invalid');
    } catch {
      setVerifyState('invalid');
    } finally {
      setVerifying(false);
    }
  };

  // F6: persist only the rates that differ from the built-in table, so a
  // future table update still reaches models the user never customized.
  const handleSaveRates = () => {
    const overrides: RateOverrides = {};
    for (const p of PROVIDERS) {
      const modelId = DEFAULT_MODEL_IDS[p];
      const draft = rateDrafts[modelId];
      if (!draft) continue;
      const input = Number(draft.input);
      const output = Number(draft.output);
      if (
        draft.input.trim() === '' ||
        draft.output.trim() === '' ||
        !Number.isFinite(input) ||
        !Number.isFinite(output) ||
        input < 0 ||
        output < 0
      ) {
        setRatesError('Rates must be numbers of 0 or more.');
        setRatesSaved(false);
        return;
      }
      const def = getDefaultRate(modelId);
      if (!def || def.inputPerM !== input || def.outputPerM !== output) {
        overrides[modelId] = { inputPerM: input, outputPerM: output };
      }
    }
    saveRateOverrides(overrides);
    setRatesError('');
    setRatesSaved(true);
  };

  const handleResetRates = () => {
    clearRateOverrides();
    setRateDrafts(buildRateDrafts());
    setRatesError('');
    setRatesSaved(false);
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      const res = await fetch('/api/auth/update-user', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          provider: localProvider,
          model: DEFAULT_MODEL_IDS[localProvider],
        }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(
          typeof payload.error === 'string' && payload.error.trim()
            ? payload.error
            : 'Could not save settings',
        );
        return;
      }
      onProviderChange(localProvider);
      onApiKeyChange(localProvider !== 'gemini' ? localKey : '');
      if (localProvider !== 'gemini') {
        try {
          const stored: Record<string, string> = JSON.parse(
            localStorage.getItem(STORAGE_KEY) || '{}',
          );
          stored[localProvider] = localKey.trim();
          localStorage.setItem(STORAGE_KEY, JSON.stringify(stored));
        } catch {
          // swallow: JSON.parse failed on existing key blob — overwrite with single-provider object
          try {
            localStorage.setItem(
              STORAGE_KEY,
              JSON.stringify({ [localProvider]: localKey.trim() }),
            );
          } catch {
            // swallow: quota / private mode — key stays in memory for the session
          }
        }
      }
      writeEnginePrefs({
        provider: localProvider,
        model:
          localProvider === 'gemini'
            ? 'gemini-2.0-flash'
            : localProvider === 'openai'
              ? 'gpt-6-astra'
              : 'claude-3-5-haiku-20241022',
      });
      onSaveSuccess();
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (!open) return null;

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-black/50"
        onClick={onClose}
        aria-hidden
      />
      <div
        ref={panelRef}
        tabIndex={-1}
        className="fixed right-0 top-0 z-50 h-full w-[360px] border-l border-border bg-popover shadow-xl outline-none transition-transform duration-300 ease-out"
        style={{ transform: open ? 'translateX(0)' : 'translateX(100%)' }}
      >
        <div className="flex items-center justify-between border-b border-border p-4">
          <h2 className="text-lg font-semibold text-foreground">AI Engine Settings</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-2 text-foreground-dim hover:bg-muted hover:text-foreground"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="p-4 space-y-4">
          <p className="text-sm text-foreground-dim">
            Current: {PROVIDER_LABELS[provider]}
          </p>
          <div className="flex flex-col gap-2">
            <span className="text-sm font-medium text-foreground-dim">Provider</span>
            <div className="grid grid-cols-3 gap-2">
              {(['gemini', 'openai', 'anthropic'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setLocalProvider(p);
                    setLocalKey(loadStoredKey(p));
                  }}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                    localProvider === p
                      ? 'border-accent bg-accent/10 text-foreground'
                      : 'border-input text-foreground-dim hover:border-zinc-500'
                  }`}
                >
                  <span
                    aria-hidden
                    className={`mr-1.5 inline-block h-2 w-2 rounded-full ${
                      p === 'gemini'
                        ? 'bg-emerald-400'
                        : p === 'openai'
                          ? 'bg-zinc-200'
                          : 'bg-purple-400'
                    }`}
                  />
                  {PROVIDER_LABELS[p].split(' ')[0]}
                </button>
              ))}
            </div>
          </div>
          {localProvider !== 'gemini' && (
            <div>
              <label className="block text-sm font-medium text-foreground-dim mb-1">
                API Key
              </label>
              <input
                type="password"
                value={localKey}
                onChange={(e) => {
                  setLocalKey(e.target.value);
                  setVerifyState('idle');
                }}
                placeholder="Paste your API key"
                className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-sm text-foreground placeholder-zinc-500 focus:border-accent focus:outline-none"
              />
              <button
                type="button"
                onClick={handleVerifyKey}
                disabled={!localKey.trim() || verifying}
                className="mt-2 rounded-lg border border-input px-3 py-1.5 text-xs text-foreground-dim hover:bg-muted disabled:opacity-50"
              >
                {verifying ? 'Verifying…' : 'Verify'}
              </button>
              {verifyState === 'valid' && (
                <p className="mt-1 text-xs text-green-500">Key verified successfully.</p>
              )}
              {verifyState === 'invalid' && !verifying && (
                <p className="mt-1 text-xs text-red-400">Could not verify this key. Check it and try again.</p>
              )}
            </div>
          )}
          <div className="border-t border-border pt-4">
            <span className="text-sm font-medium text-foreground-dim">
              Model rates (estimates)
            </span>
            <p className="mt-1 text-xs text-muted-foreground">
              Published list prices as of {MODEL_RATES_AS_OF} (USD per 1M
              tokens). Estimates only — your provider bill is
              authoritative. Overrides are stored only in this browser.
            </p>
            <div className="mt-3 space-y-3">
              {PROVIDERS.map((p) => {
                const modelId = DEFAULT_MODEL_IDS[p];
                const draft = rateDrafts[modelId] ?? { input: '', output: '' };
                return (
                  <div key={modelId}>
                    <span className="text-xs font-medium text-foreground-dim">
                      {PROVIDER_LABELS[p]} · {modelId}
                    </span>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <label className="block">
                        <span className="text-[11px] text-muted-foreground">
                          Input $/1M
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={draft.input}
                          onChange={(e) => {
                            setRateDrafts((d) => ({
                              ...d,
                              [modelId]: { ...draft, input: e.target.value },
                            }));
                            setRatesSaved(false);
                          }}
                          aria-label={`${PROVIDER_LABELS[p]} input rate`}
                          className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                        />
                      </label>
                      <label className="block">
                        <span className="text-[11px] text-muted-foreground">
                          Output $/1M
                        </span>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={draft.output}
                          onChange={(e) => {
                            setRateDrafts((d) => ({
                              ...d,
                              [modelId]: { ...draft, output: e.target.value },
                            }));
                            setRatesSaved(false);
                          }}
                          aria-label={`${PROVIDER_LABELS[p]} output rate`}
                          className="w-full rounded-lg border border-input bg-muted px-3 py-2 text-sm text-foreground focus:border-accent focus:outline-none"
                        />
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
            {ratesError && (
              <p className="mt-2 text-xs text-red-400">{ratesError}</p>
            )}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={handleSaveRates}
                className="rounded-lg border border-input px-3 py-1.5 text-xs text-foreground-dim hover:bg-muted"
              >
                Save rates
              </button>
              <button
                type="button"
                onClick={handleResetRates}
                className="rounded-lg border border-input px-3 py-1.5 text-xs text-foreground-dim hover:bg-muted"
              >
                Reset to defaults
              </button>
            </div>
            {ratesSaved && (
              <p className="mt-1 text-xs text-green-500">Rates saved.</p>
            )}
          </div>
          {saveError && (
            <p className="rounded-lg border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300">
              {saveError}
            </p>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="w-full rounded-lg bg-accent py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
    </>
  );
}
