import { describe, expect, it } from 'vitest';
import {
  SIGNAL_TONE,
  convictionRank,
  gateTone,
  parseSymbols,
  signalRank,
  sortScanRows,
} from '../signal';
import type { ScanRow } from '../types';

function row(overrides: Partial<ScanRow>): ScanRow {
  return {
    ticker: 'AAA',
    signal: 'Consider',
    conviction: null,
    slope: 0.1,
    iv_rv: 1.3,
    iv_percentile: 50,
    expected_move_pct: 4,
    adv_millions: 2,
    next_earnings: null,
    ...overrides,
  };
}

describe('signal tone mapping', () => {
  it('maps the PRD traffic-light', () => {
    expect(SIGNAL_TONE.Recommend).toBe('good');
    expect(SIGNAL_TONE.Consider).toBe('warn');
    expect(SIGNAL_TONE.Avoid).toBe('bad');
  });
});

describe('ranking', () => {
  it('orders signals Recommend, Consider, Avoid', () => {
    expect(signalRank('Recommend')).toBeLessThan(signalRank('Consider'));
    expect(signalRank('Consider')).toBeLessThan(signalRank('Avoid'));
  });

  it('orders conviction High above Standard above none', () => {
    expect(convictionRank('High')).toBeLessThan(convictionRank('Standard'));
    expect(convictionRank('Standard')).toBeLessThan(convictionRank(null));
  });
});

describe('sortScanRows', () => {
  it('sorts by signal, then conviction, then IV percentile descending', () => {
    const rows = [
      row({ ticker: 'AVOID', signal: 'Avoid', iv_percentile: 99 }),
      row({ ticker: 'CONSIDER', signal: 'Consider', iv_percentile: 80 }),
      row({ ticker: 'REC_STD', signal: 'Recommend', conviction: 'Standard', iv_percentile: 95 }),
      row({ ticker: 'REC_HIGH', signal: 'Recommend', conviction: 'High', iv_percentile: 71 }),
    ];
    expect(sortScanRows(rows).map((r) => r.ticker)).toEqual([
      'REC_HIGH',
      'REC_STD',
      'CONSIDER',
      'AVOID',
    ]);
  });

  it('breaks conviction ties on IV percentile, highest first', () => {
    const rows = [
      row({ ticker: 'LOW', signal: 'Recommend', conviction: 'High', iv_percentile: 72 }),
      row({ ticker: 'HIGH', signal: 'Recommend', conviction: 'High', iv_percentile: 96 }),
    ];
    expect(sortScanRows(rows).map((r) => r.ticker)).toEqual(['HIGH', 'LOW']);
  });

  it('does not mutate the input array', () => {
    const rows = [
      row({ ticker: 'B', signal: 'Avoid' }),
      row({ ticker: 'A', signal: 'Recommend' }),
    ];
    const snapshot = rows.map((r) => r.ticker);
    sortScanRows(rows);
    expect(rows.map((r) => r.ticker)).toEqual(snapshot);
  });
});

describe('gateTone', () => {
  it('marks a failed required gate as bad — that is what kills the signal', () => {
    expect(gateTone(false, true)).toBe('bad');
    expect(gateTone(true, true)).toBe('good');
  });

  it('treats advisory gates differently: they only affect conviction', () => {
    expect(gateTone(true, false)).toBe('accent');
    expect(gateTone(false, false)).toBe('neutral');
  });
});

describe('parseSymbols', () => {
  it('accepts commas, spaces, and newlines', () => {
    expect(parseSymbols('aapl, msft nvda\namd')).toEqual(['AAPL', 'AMD', 'MSFT', 'NVDA']);
  });

  it('uppercases, dedupes, and sorts', () => {
    expect(parseSymbols('tsla, TSLA,  tsla')).toEqual(['TSLA']);
  });

  it('drops empty fragments from trailing separators', () => {
    expect(parseSymbols('AAPL,,  ,MSFT,')).toEqual(['AAPL', 'MSFT']);
  });

  it('returns an empty list for blank input', () => {
    expect(parseSymbols('   ')).toEqual([]);
    expect(parseSymbols('')).toEqual([]);
  });
});
