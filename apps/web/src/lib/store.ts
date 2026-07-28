'use client';

import {
  DEFAULT_THRESHOLDS,
  type MarketInputs,
  type ProviderName,
  type QuoteMeta,
  type Thresholds,
} from '@volatility/core';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/**
 * Client state — the inputs, thresholds, and portfolio value that drive every
 * panel.
 *
 * This is the direct replacement for Streamlit's `session_state`, with one
 * upgrade: it persists to localStorage, so a refresh no longer wipes the setup
 * you were working on.
 *
 * Derived values (signal, metrics, trade plan) are deliberately NOT stored here.
 * They come from the API on every input change so there is exactly one
 * implementation of the strategy math.
 */

export const DEMO_FALLBACK: MarketInputs = {
  ticker: 'DEMO',
  spot: 150,
  iv_near: 0.85,
  iv_45: 0.55,
  iv_30: 0.7,
  rv_30: 0.45,
  volume: 4_500_000,
  atm_call: 4.2,
  atm_put: 3.9,
  drift: 0.018,
  historical_iv_series: [],
  hist_moves: [0.028, -0.034, 0.025, -0.041, 0.03, -0.022],
};

interface EngineState {
  inputs: MarketInputs;
  thresholds: Thresholds;
  portfolioValue: number;
  provider: ProviderName;
  quoteMeta: QuoteMeta | null;
  /** Broker's real quote, overriding the Black-Scholes estimate. */
  debitOverride: number | null;
  flash: string | null;

  setInput: <K extends keyof MarketInputs>(key: K, value: MarketInputs[K]) => void;
  setInputs: (inputs: MarketInputs, meta?: QuoteMeta | null) => void;
  setThreshold: <K extends keyof Thresholds>(key: K, value: Thresholds[K]) => void;
  setPortfolioValue: (value: number) => void;
  setProvider: (provider: ProviderName) => void;
  setDebitOverride: (value: number | null) => void;
  setFlash: (message: string | null) => void;
}

export const useEngineStore = create<EngineState>()(
  persist(
    (set) => ({
      inputs: DEMO_FALLBACK,
      thresholds: DEFAULT_THRESHOLDS,
      portfolioValue: 100_000,
      provider: 'yahoo',
      quoteMeta: null,
      debitOverride: null,
      flash: null,

      setInput: (key, value) =>
        set((state) => ({ inputs: { ...state.inputs, [key]: value } })),

      setInputs: (inputs, meta = null) =>
        set({
          inputs,
          quoteMeta: meta,
          // A new symbol's debit has nothing to do with the previous one's.
          debitOverride: null,
        }),

      setThreshold: (key, value) =>
        set((state) => ({ thresholds: { ...state.thresholds, [key]: value } })),

      setPortfolioValue: (portfolioValue) => set({ portfolioValue }),
      setProvider: (provider) => set({ provider }),
      setDebitOverride: (debitOverride) => set({ debitOverride }),
      setFlash: (flash) => set({ flash }),
    }),
    {
      name: 'volatility-engine',
      // The IV series is up to 252 floats and is refetched with the quote;
      // keeping it out of localStorage keeps writes cheap.
      partialize: (state) => ({
        inputs: { ...state.inputs, historical_iv_series: [] },
        thresholds: state.thresholds,
        portfolioValue: state.portfolioValue,
        provider: state.provider,
      }),
    },
  ),
);
