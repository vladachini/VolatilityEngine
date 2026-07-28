'use client';

import type { Tone } from '@volatility/core';
import { toneColors } from '@volatility/theme';
import type { ReactNode } from 'react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

// ======================================================================
// Layout
// ======================================================================
export function Section({
  title,
  sub,
  right,
  children,
}: {
  title: string;
  sub?: string;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="mt-8 first:mt-0">
      <header className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-ink">{title}</h2>
          {sub ? <p className="mt-0.5 text-xs text-muted">{sub}</p> : null}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

export function Panel({
  children,
  className,
  as: Tag = 'div',
}: {
  children: ReactNode;
  className?: string;
  as?: 'div' | 'article' | 'aside';
}) {
  return <Tag className={cx('panel panel-hover p-4', className)}>{children}</Tag>;
}

// ======================================================================
// Metric card
// ======================================================================
export function MetricCard({
  label,
  value,
  sub,
  tone = 'neutral',
}: {
  label: string;
  value: string;
  sub?: string;
  tone?: Tone;
}) {
  return (
    <Panel className="flex flex-col justify-between gap-1">
      <span className="kicker">{label}</span>
      <span
        className="mono text-2xl font-semibold leading-tight"
        style={{ color: tone === 'neutral' ? undefined : toneColors[tone] }}
      >
        {value}
      </span>
      {sub ? <span className="text-[0.7rem] leading-snug text-muted">{sub}</span> : null}
    </Panel>
  );
}

export function CardsGrid({ children }: { children: ReactNode }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{children}</div>
  );
}

// ======================================================================
// Pills — the gate indicators on the signal hero
// ======================================================================
export function Pill({
  label,
  detail,
  tone,
  passed,
}: {
  label: string;
  detail: string;
  tone: Tone;
  passed: boolean;
}) {
  const color = toneColors[tone];
  return (
    <span
      title={detail}
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.7rem] font-medium"
      style={{
        borderColor: `${color}55`,
        background: `${color}14`,
        color,
      }}
    >
      {/* Glyph, not color alone: the pass/fail state must survive colorblindness
          and grayscale printing. */}
      <span aria-hidden className="text-[0.65rem] font-bold leading-none">
        {passed ? '✓' : '✕'}
      </span>
      {label}
      <span className="sr-only">
        {passed ? 'passed' : 'failed'}: {detail}
      </span>
    </span>
  );
}

// ======================================================================
// Notices
// ======================================================================
export function Note({ children, tone = 'neutral' }: { children: ReactNode; tone?: Tone }) {
  const color = toneColors[tone];
  return (
    <div
      className="rounded-panel border px-4 py-3 text-sm leading-relaxed"
      style={{ borderColor: `${color}40`, background: `${color}0f`, color: '#cbd5e1' }}
    >
      {children}
    </div>
  );
}

// ======================================================================
// Table
// ======================================================================
export function Table({
  headers,
  children,
  caption,
}: {
  headers: string[];
  children: ReactNode;
  caption?: string;
}) {
  return (
    // Wide tables scroll inside their own container so the page body never does.
    <div className="overflow-x-auto">
      <table className="w-full min-w-[32rem] border-collapse text-sm">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr>
            {headers.map((h) => (
              <th
                key={h}
                scope="col"
                className="border-b border-panel-border px-3 py-2 text-left text-[0.7rem] font-semibold uppercase tracking-wide text-muted"
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

export function Td({
  children,
  mono,
  tone,
  className,
}: {
  children: ReactNode;
  mono?: boolean;
  tone?: Tone;
  className?: string;
}) {
  return (
    <td
      className={cx('border-b border-panel-border px-3 py-2', mono && 'mono', className)}
      style={tone ? { color: toneColors[tone] } : undefined}
    >
      {children}
    </td>
  );
}

// ======================================================================
// Form controls
// ======================================================================
export function NumberField({
  label,
  value,
  onChange,
  step = 0.01,
  min,
  max,
  hint,
  prefix,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  hint?: string;
  prefix?: string;
  suffix?: string;
}) {
  return (
    <label className="block">
      <span className="kicker">{label}</span>
      <span className="mt-1 flex items-center rounded-lg border border-panel-border bg-elevated/60 px-2 focus-within:border-accent">
        {prefix ? <span className="pr-1 text-sm text-muted">{prefix}</span> : null}
        <input
          type="number"
          className="focusable w-full bg-transparent py-2 text-sm mono text-ink"
          value={Number.isFinite(value) ? value : ''}
          step={step}
          min={min}
          max={max}
          onChange={(e) => {
            const next = Number.parseFloat(e.target.value);
            onChange(Number.isFinite(next) ? next : 0);
          }}
        />
        {suffix ? <span className="pl-1 text-sm text-muted">{suffix}</span> : null}
      </span>
      {hint ? <span className="mt-1 block text-[0.68rem] text-muted">{hint}</span> : null}
    </label>
  );
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  uppercase,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  uppercase?: boolean;
}) {
  return (
    <label className="block">
      <span className="kicker">{label}</span>
      <input
        className={cx(
          'focusable mt-1 w-full rounded-lg border border-panel-border bg-elevated/60 px-3 py-2 text-sm text-ink focus:border-accent',
          uppercase && 'uppercase mono',
        )}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(uppercase ? e.target.value.toUpperCase() : e.target.value)}
      />
    </label>
  );
}

export function Slider({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  format,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min: number;
  max: number;
  step?: number;
  format?: (value: number) => string;
}) {
  return (
    <label className="block">
      <span className="flex items-baseline justify-between">
        <span className="kicker">{label}</span>
        <span className="mono text-sm text-ink-dim">{format ? format(value) : value}</span>
      </span>
      <input
        type="range"
        className="focusable mt-2 w-full accent-[#818cf8]"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number.parseFloat(e.target.value))}
      />
    </label>
  );
}

export function Button({
  children,
  onClick,
  variant = 'default',
  disabled,
  type = 'button',
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  variant?: 'default' | 'primary' | 'ghost';
  disabled?: boolean;
  type?: 'button' | 'submit';
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={cx(
        'focusable rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variant === 'primary' && 'bg-accent text-[#0b0f17] hover:bg-accent/85',
        variant === 'default' &&
          'border border-panel-border bg-elevated/60 text-ink hover:border-panel-border-hi',
        variant === 'ghost' && 'text-muted hover:text-ink',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({
  options,
  value,
  onChange,
  label,
}: {
  options: Array<{ value: string; label: string }>;
  value: string;
  onChange: (value: string) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label}>
      <span className="kicker">{label}</span>
      <div className="mt-1 flex flex-wrap gap-1 rounded-lg border border-panel-border bg-elevated/40 p-1">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={value === option.value}
            onClick={() => onChange(option.value)}
            className={cx(
              'focusable flex-1 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors',
              value === option.value
                ? 'bg-accent text-[#0b0f17]'
                : 'text-muted hover:text-ink',
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-dim">
      <input
        type="checkbox"
        className="focusable h-4 w-4 rounded border-panel-border accent-[#818cf8]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

export function Spinner({ label = 'Loading' }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-xs text-muted" role="status">
      <span
        aria-hidden
        className="h-3 w-3 animate-spin rounded-full border-2 border-muted/30 border-t-accent"
      />
      {label}
    </span>
  );
}
