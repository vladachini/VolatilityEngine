import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_THRESHOLDS,
  type MarketInputs,
  type ProviderName,
  type QuoteMeta,
  type Thresholds,
} from '@volatility/core';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/**
 * Mobile client state.
 *
 * Same shape as the web store so behaviour matches across platforms; only the
 * persistence backend differs (AsyncStorage instead of localStorage). Derived
 * values stay out of here — the API owns the strategy math.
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
  debitOverride: number | null;
  hydrated: boolean;

  setInput: <K extends keyof MarketInputs>(key: K, value: MarketInputs[K]) => void;
  setInputs: (inputs: MarketInputs, meta?: QuoteMeta | null) => void;
  setThreshold: <K extends keyof Thresholds>(key: K, value: Thresholds[K]) => void;
  setPortfolioValue: (value: number) => void;
  setProvider: (provider: ProviderName) => void;
  setDebitOverride: (value: number | null) => void;
  setHydrated: () => void;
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
      hydrated: false,

      setInput: (key, value) =>
        set((state) => ({ inputs: { ...state.inputs, [key]: value } })),
      setInputs: (inputs, meta = null) =>
        set({ inputs, quoteMeta: meta, debitOverride: null }),
      setThreshold: (key, value) =>
        set((state) => ({ thresholds: { ...state.thresholds, [key]: value } })),
      setPortfolioValue: (portfolioValue) => set({ portfolioValue }),
      setProvider: (provider) => set({ provider }),
      setDebitOverride: (debitOverride) => set({ debitOverride }),
      setHydrated: () => set({ hydrated: true }),
    }),
    {
      name: 'volatility-engine',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({
        // Same reasoning as the web store: the IV series is up to 252 floats and
        // is refetched with the quote, so it does not belong in storage.
        inputs: { ...state.inputs, historical_iv_series: [] },
        thresholds: state.thresholds,
        portfolioValue: state.portfolioValue,
        provider: state.provider,
      }),
      onRehydrateStorage: () => (state) => state?.setHydrated(),
    },
  ),
);
