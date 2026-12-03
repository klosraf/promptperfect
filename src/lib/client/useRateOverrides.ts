'use client';

import { useEffect, useState } from 'react';
import {
  loadRateOverrides,
  RATE_OVERRIDES_CHANGED_EVENT,
  type RateOverrides,
} from '@/lib/modelRates';

/**
 * Live view of the user's model-rate overrides (localStorage). Refreshes
 * when the Settings editor saves or resets them, and on cross-tab
 * `storage` events. Starts empty so SSR and first paint use table rates.
 */
export function useRateOverrides(): RateOverrides {
  const [overrides, setOverrides] = useState<RateOverrides>({});
  useEffect(() => {
    const refresh = () => setOverrides(loadRateOverrides());
    refresh();
    window.addEventListener('storage', refresh);
    window.addEventListener(RATE_OVERRIDES_CHANGED_EVENT, refresh);
    return () => {
      window.removeEventListener('storage', refresh);
      window.removeEventListener(RATE_OVERRIDES_CHANGED_EVENT, refresh);
    };
  }, []);
  return overrides;
}
