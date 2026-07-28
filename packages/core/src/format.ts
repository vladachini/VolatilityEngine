/**
 * Display formatters.
 *
 * Shared so a number renders identically on web and mobile — a slope shown as
 * +0.300 in one place and 0.3 in the other reads like two different numbers.
 */

export function currency(value: number, digits = 0): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

export function percent(value: number, digits = 1): string {
  return `${(value * 100).toFixed(digits)}%`;
}

/** Percentages that arrive already scaled (e.g. an IV percentile of 78). */
export function percentPoints(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

export function signed(value: number, digits = 3): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
}

export function signedPercent(value: number, digits = 1): string {
  return `${value >= 0 ? '+' : ''}${(value * 100).toFixed(digits)}%`;
}

export function compactNumber(value: number): string {
  if (Math.abs(value) >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (Math.abs(value) >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (Math.abs(value) >= 1e3) return `${(value / 1e3).toFixed(1)}K`;
  return value.toFixed(0);
}

export function millions(value: number, digits = 1): string {
  return `${(value / 1e6).toFixed(digits)}M`;
}

export function ratio(value: number, digits = 2): string {
  return value.toFixed(digits);
}

/** "in 3 days" / "tomorrow" / "today" for the next-earnings date. */
export function relativeDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const target = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;

  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days === -1) return 'yesterday';
  if (days > 0) return `in ${days} days`;
  return `${Math.abs(days)} days ago`;
}

/**
 * "just now" / "3m ago" / "2h ago" for a timestamp in millis.
 *
 * Matters more than it looks on a market screen: quotes are ~15 minutes delayed
 * and the server caches them for 10 more, so a user needs to know whether they
 * are looking at a fresh read or something from half an hour ago.
 */
export function timeAgo(timestamp: number | null | undefined, now = Date.now()): string | null {
  if (timestamp == null || !Number.isFinite(timestamp)) return null;
  const seconds = Math.max(0, Math.round((now - timestamp) / 1000));
  if (seconds < 10) return 'just now';
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
