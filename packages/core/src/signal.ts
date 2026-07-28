/**
 * Signal presentation helpers.
 *
 * The routing decision itself is the API's job (PRD §3) — nothing here re-derives
 * a signal. This only maps a signal to how it should look and sort.
 */

import type { Conviction, ScanRow, Signal } from './types';

export type Tone = 'good' | 'warn' | 'bad' | 'accent' | 'neutral';

export const SIGNAL_TONE: Record<Signal, Tone> = {
  Recommend: 'good',
  Consider: 'warn',
  Avoid: 'bad',
};

export const SIGNAL_BLURB: Record<Signal, string> = {
  Recommend: 'All structural gates pass — the IV-crush setup is present.',
  Consider: 'Backwardation is present but at least one gate fails.',
  Avoid: 'No backwardation — the IV-crush edge does not exist here.',
};

const SIGNAL_RANK: Record<Signal, number> = { Recommend: 0, Consider: 1, Avoid: 2 };
const CONVICTION_RANK: Record<string, number> = { High: 0, Standard: 1, '—': 2 };

export function signalRank(signal: Signal): number {
  return SIGNAL_RANK[signal];
}

export function convictionRank(conviction: Conviction | null): number {
  return CONVICTION_RANK[conviction ?? '—'] ?? 2;
}

/**
 * Rank scanner rows the way the engine's scanner does: signal, then conviction,
 * then IV percentile descending. Mirrors `scan_symbols` in the API so a
 * client-side re-sort cannot disagree with the server's ordering.
 */
export function sortScanRows(rows: ScanRow[]): ScanRow[] {
  return [...rows].sort(
    (a, b) =>
      signalRank(a.signal) - signalRank(b.signal) ||
      convictionRank(a.conviction) - convictionRank(b.conviction) ||
      b.iv_percentile - a.iv_percentile,
  );
}

/** Tone for a metric that passes/fails a gate. */
export function gateTone(passed: boolean, required: boolean): Tone {
  if (required) return passed ? 'good' : 'bad';
  return passed ? 'accent' : 'neutral';
}

export function parseSymbols(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean),
    ),
  ).sort();
}
