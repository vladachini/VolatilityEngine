'use client';

import {
  ApiError,
  type EvaluateResponse,
  type SizingResponse,
  type TradePlanResponse,
} from '@volatility/core';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { useEngineStore } from '@/lib/store';

/**
 * Re-evaluates on every input change, debounced.
 *
 * The Streamlit app got live recomputation for free by rerunning the script.
 * Here it costs one debounced round trip — worth it to keep exactly one
 * implementation of the strategy math instead of a second one in TypeScript.
 */
const DEBOUNCE_MS = 250;

export function useEngine() {
  const { inputs, thresholds, portfolioValue, debitOverride } = useEngineStore();

  const [evaluation, setEvaluation] = useState<EvaluateResponse | null>(null);
  const [plan, setPlan] = useState<TradePlanResponse | null>(null);
  const [sizing, setSizing] = useState<SizingResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Discard responses from superseded requests so a slow earlier call can never
  // overwrite a newer result.
  const requestId = useRef(0);

  useEffect(() => {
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
      } catch (e) {
        if (id !== requestId.current) return;
        setError(
          e instanceof ApiError
            ? e.message
            : 'Could not reach the API. Start it with `pnpm dev:api`.',
        );
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [inputs, thresholds, portfolioValue, debitOverride]);

  return { evaluation, plan, sizing, loading, error };
}
