import {
  ApiError,
  type EvaluateResponse,
  type SizingResponse,
  type TradePlanResponse,
} from '@volatility/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

const DEBOUNCE_MS = 300;

/**
 * Re-evaluates on input change, debounced. Identical contract to the web hook so
 * the two clients cannot drift.
 */
export function useEngine() {
  const { inputs, thresholds, portfolioValue, debitOverride, hydrated } = useEngineStore();

  const [evaluation, setEvaluation] = useState<EvaluateResponse | null>(null);
  const [plan, setPlan] = useState<TradePlanResponse | null>(null);
  const [sizing, setSizing] = useState<SizingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const requestId = useRef(0);
  // Bumping this re-runs the effect without changing any input, which is what a
  // manual refresh needs: same request, fresh answer.
  const [nonce, setNonce] = useState(0);

  /**
   * Pull-to-refresh and error retry.
   *
   * Refetches the quote first when a real provider is selected, so a refresh
   * actually pulls new market data rather than just re-evaluating stale inputs —
   * which is what a user pulling down on a market screen expects.
   */
  const refresh = useCallback(async () => {
    setRefreshing(true);
    const state = useEngineStore.getState();
    try {
      if (state.provider !== 'demo' && state.inputs.ticker && state.inputs.ticker !== 'DEMO') {
        const quote = await api.quote(state.inputs.ticker, state.provider, true);
        state.setInputs(quote.inputs, quote.meta);
      }
    } catch {
      // Quote refresh is best-effort; the re-evaluation below still runs and will
      // surface a connection error if the API is genuinely unreachable.
    } finally {
      setNonce((n) => n + 1);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    // Wait for AsyncStorage rehydration, or the first request goes out with
    // defaults and immediately gets superseded.
    if (!hydrated) return;

    const id = ++requestId.current;
    setLoading(true);

    const timer = setTimeout(async () => {
      try {
        const [evaluation, plan, sizing] = await Promise.all([
          api.evaluate(inputs, thresholds),
          api.tradePlan({
            inputs,
            thresholds,
            portfolio_value: portfolioValue,
            debit_per_spread: debitOverride,
          }),
          api.sizing(portfolioValue),
        ]);
        if (id !== requestId.current) return;
        setEvaluation(evaluation);
        setPlan(plan);
        setSizing(sizing);
        setError(null);
        setUpdatedAt(Date.now());
      } catch (e) {
        if (id !== requestId.current) return;
        setError(
          e instanceof ApiError
            ? e.message
            : 'Could not reach the engine. Check that it is running and reachable from this device.',
        );
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [inputs, thresholds, portfolioValue, debitOverride, hydrated, nonce]);

  return { evaluation, plan, sizing, loading, error, refresh, refreshing, updatedAt };
}

/**
 * Refills the IV history that persistence drops.
 *
 * Without this, every cold start computes an IV percentile of 0% and silently
 * downgrades a Recommend to a Consider — the same trap the web app had.
 */
export function useBootstrap() {
  const { provider, setInputs, hydrated } = useEngineStore();
  const started = useRef(false);

  useEffect(() => {
    if (!hydrated || started.current) return;
    started.current = true;

    (async () => {
      const current = useEngineStore.getState().inputs;
      if (current.historical_iv_series.length > 0) return;
      try {
        if (!current.ticker || current.ticker === 'DEMO') {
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
        // Offline: useEngine surfaces the connection error.
      }
    })();
  }, [hydrated, provider, setInputs]);
}
