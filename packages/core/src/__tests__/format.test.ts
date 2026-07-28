import { describe, expect, it, vi } from 'vitest';
import {
  compactNumber,
  currency,
  formatDate,
  millions,
  percent,
  percentPoints,
  ratio,
  relativeDate,
  signed,
  signedPercent,
  timeAgo,
} from '../format';

describe('currency', () => {
  it('renders whole dollars by default', () => {
    expect(currency(6000)).toBe('$6,000');
    expect(currency(100_000)).toBe('$100,000');
  });

  it('honours a digit count for per-share prices', () => {
    expect(currency(3.42, 2)).toBe('$3.42');
  });

  it('renders negatives without losing the sign', () => {
    expect(currency(-1500)).toBe('-$1,500');
  });

  it('renders zero', () => {
    expect(currency(0)).toBe('$0');
  });
});

describe('percent', () => {
  it('scales a decimal fraction to a percentage', () => {
    expect(percent(0.0324, 2)).toBe('3.24%');
    expect(percent(0.62)).toBe('62.0%');
  });

  it('handles values above 100%', () => {
    expect(percent(1.55)).toBe('155.0%');
  });

  it('does not re-scale already-scaled values', () => {
    // The IV percentile arrives as 78, not 0.78 — a different formatter.
    expect(percentPoints(78)).toBe('78%');
    expect(percentPoints(78.4, 1)).toBe('78.4%');
  });
});

describe('signed', () => {
  it('always shows the sign, which is the whole point for term slope', () => {
    expect(signed(0.3)).toBe('+0.300');
    expect(signed(-0.15)).toBe('-0.150');
  });

  it('treats zero as non-negative', () => {
    expect(signed(0)).toBe('+0.000');
  });

  it('formats signed percentages', () => {
    expect(signedPercent(0.1034, 2)).toBe('+10.34%');
    expect(signedPercent(-0.05)).toBe('-5.0%');
  });
});

describe('compactNumber and millions', () => {
  it('abbreviates by magnitude', () => {
    expect(compactNumber(4_500_000)).toBe('4.5M');
    expect(compactNumber(1_200_000_000)).toBe('1.2B');
    expect(compactNumber(4_500)).toBe('4.5K');
    expect(compactNumber(450)).toBe('450');
  });

  it('renders ADV in millions of shares', () => {
    expect(millions(4_500_000)).toBe('4.5M');
    expect(millions(1_000_000)).toBe('1.0M');
  });
});

describe('ratio', () => {
  it('fixes IV/RV to two places', () => {
    expect(ratio(1.5555)).toBe('1.56');
  });
});

describe('relativeDate', () => {
  it('describes the next earnings date in human terms', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-07-28T12:00:00'));

    expect(relativeDate('2026-07-28')).toBe('today');
    expect(relativeDate('2026-07-29')).toBe('tomorrow');
    expect(relativeDate('2026-07-27')).toBe('yesterday');
    expect(relativeDate('2026-08-04')).toBe('in 7 days');
    expect(relativeDate('2026-07-21')).toBe('7 days ago');

    vi.useRealTimers();
  });

  it('returns null rather than throwing on missing or bad input', () => {
    expect(relativeDate(null)).toBeNull();
    expect(relativeDate(undefined)).toBeNull();
    expect(relativeDate('not-a-date')).toBeNull();
  });
});

describe('timeAgo', () => {
  const now = 1_700_000_000_000;

  it('describes recency at each scale', () => {
    expect(timeAgo(now - 3_000, now)).toBe('just now');
    expect(timeAgo(now - 30_000, now)).toBe('30s ago');
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5m ago');
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3h ago');
    expect(timeAgo(now - 2 * 86_400_000, now)).toBe('2d ago');
  });

  it('returns null for a missing timestamp rather than a bogus duration', () => {
    expect(timeAgo(null)).toBeNull();
    expect(timeAgo(undefined)).toBeNull();
    expect(timeAgo(Number.NaN)).toBeNull();
  });

  it('never reports a negative age when clocks disagree', () => {
    expect(timeAgo(now + 60_000, now)).toBe('just now');
  });
});

describe('formatDate', () => {
  it('formats an ISO timestamp', () => {
    expect(formatDate('2026-07-28T00:00:00Z')).toMatch(/2026/);
  });

  it('passes through an unparseable value instead of showing "Invalid Date"', () => {
    expect(formatDate('garbage')).toBe('garbage');
  });
});
