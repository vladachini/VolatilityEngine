'use client';

import { type EvaluateResponse, gateTone } from '@volatility/core';
import { signalColors } from '@volatility/theme';
import { Pill } from '@/components/ui';

/**
 * The PRD §8 signal banner: green / yellow / red, plus the per-gate breakdown.
 *
 * The signal word itself is spelled out rather than shown as a colored bar, so
 * the verdict survives colorblindness, grayscale, and a screenshot.
 */
export function SignalHero({
  result,
  ticker,
  loading,
}: {
  result: EvaluateResponse | null;
  ticker: string;
  loading?: boolean;
}) {
  if (!result) {
    return (
      <div className="panel h-[8.5rem] animate-pulse" aria-busy="true" aria-label="Evaluating" />
    );
  }

  const color = signalColors[result.signal];

  return (
    <div
      className="panel relative overflow-hidden p-5"
      style={{ borderColor: `${color}55`, background: `${color}0f` }}
      aria-live="polite"
      aria-busy={loading}
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-1"
        style={{ background: color }}
      />

      <div className="flex flex-wrap items-center gap-3">
        <span
          className="text-2xl font-extrabold uppercase tracking-tight"
          style={{ color }}
        >
          {result.signal}
        </span>
        <span className="mono text-lg text-ink-dim">{ticker}</span>
        {result.conviction && (
          <span
            className="rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold"
            style={{
              borderColor: `${color}66`,
              color,
            }}
          >
            {result.conviction === 'High' ? 'High conviction' : 'Standard'}
          </span>
        )}
        {loading && <span className="text-[0.7rem] text-muted">updating…</span>}
      </div>

      <p className="mt-2 max-w-3xl text-sm leading-relaxed text-ink-dim">{result.reason}</p>

      <ul className="mt-3 flex flex-wrap gap-1.5">
        {result.checks.map((check) => (
          <li key={check.label}>
            <Pill
              label={check.label}
              detail={check.detail}
              passed={check.passed}
              tone={gateTone(check.passed, check.required)}
            />
          </li>
        ))}
      </ul>

      <p className="mt-2 text-[0.68rem] text-muted">
        Solid pills are the four §3 gates that decide the signal. The magnitude premium
        is advisory — it upgrades a Recommend to high conviction.
      </p>
    </div>
  );
}
