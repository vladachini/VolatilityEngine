'use client';

import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

/**
 * Rehydrates the IV history series on first mount.
 *
 * The store deliberately keeps `historical_iv_series` out of localStorage — it is
 * up to 252 floats and gets refetched with the quote anyway. The consequence is
 * that a fresh load (or a reload) starts with an empty series, which makes the
 * IV percentile compute as 0% and silently downgrades a Recommend to a Consider.
 *
 * So: whenever the series is missing, refill it from the source of truth — the
 * demo fixture for the demo ticker, otherwise a live quote for whatever symbol
 * was persisted.
 */
export function useBootstrap() {
  const { inputs, provider, setInputs } = useEngineStore();
  const [ready, setReady] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    // Zustand's persist middleware rehydrates asynchronously; read the store
    // directly rather than trusting the first render's snapshot.
    const current = useEngineStore.getState().inputs;
    if (current.historical_iv_series.length > 0) {
      setReady(true);
      return;
    }

    (async () => {
      try {
        const isDemo = !current.ticker || current.ticker === 'DEMO';
        if (isDemo) {
          const demo = await api.demoInputs();
          setInputs(demo, { source: 'demo fixture', cached: false });
        } else {
          const quote = await api.quote(
            current.ticker,
            provider === 'demo' ? 'yahoo' : provider,
          );
          setInputs(quote.inputs, quote.meta);
        }
      } catch {
        // Offline or API down: the dashboard still renders from the persisted
        // inputs, and useEngine surfaces the connection error.
      } finally {
        setReady(true);
      }
    })();
    // Intentionally mount-only: this is a one-shot repair of persisted state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { ready, inputs };
}
