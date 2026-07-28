'use client';

/**
 * Chart components.
 *
 * Conventions applied throughout, so the set reads as one system:
 *  - 2px lines, ≥8px markers, recessive grid, no gridline on the category axis.
 *  - A single series carries no legend box — the chart title names it. Two or
 *    more series always get a legend.
 *  - Every chart ships a hover tooltip; a static chart is an unfinished chart.
 *  - Where a series is split by sign (payoff, P&L), position relative to zero
 *    already encodes the split, so color is never the only cue.
 */

import { alpha, colors } from '@volatility/theme';
import type { ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

const AXIS = { stroke: colors.muted, fontSize: 11, fontFamily: 'JetBrains Mono, monospace' };
const GRID = colors.grid;

function ChartFrame({
  title,
  legend,
  height,
  children,
}: {
  title?: string;
  legend?: ReactNode;
  height: number;
  children: React.ReactElement;
}) {
  return (
    <div>
      {(title || legend) && (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {title ? <p className="text-xs font-medium text-ink-dim">{title}</p> : <span />}
          {legend}
        </div>
      )}
      <div style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          {children}
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function Legend({ items }: { items: Array<{ color: string; label: string }> }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5 text-[0.7rem] text-muted">
          <span
            aria-hidden
            className="h-2 w-2 rounded-full"
            style={{ background: item.color }}
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const tooltipStyle = {
  contentStyle: {
    background: '#111827',
    border: `1px solid ${colors.panelBorderHi}`,
    borderRadius: 10,
    fontSize: 12,
    fontFamily: 'JetBrains Mono, monospace',
    color: colors.text,
  },
  labelStyle: { color: colors.muted, fontSize: 11 },
  cursor: { stroke: colors.panelBorderHi, strokeWidth: 1 },
} as const;

// ======================================================================
// IV term structure — the backwardation picture
// ======================================================================
export function TermStructureChart({
  ivNear,
  iv30,
  iv45,
  nearDays = 7,
  slope,
}: {
  ivNear: number;
  iv30: number;
  iv45: number;
  nearDays?: number;
  slope: number;
}) {
  const data = [
    { days: nearDays, iv: ivNear * 100, label: 'front' },
    { days: 30, iv: iv30 * 100, label: '30d' },
    { days: 45, iv: iv45 * 100, label: '45d' },
  ];
  const backwardation = slope > 0;

  return (
    <ChartFrame
      title={
        backwardation
          ? 'Backwardation — front IV elevated'
          : 'Contango / flat — no front premium'
      }
      height={240}
    >
      <LineChart data={data} margin={{ top: 16, right: 20, bottom: 4, left: -8 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="days"
          type="number"
          domain={[2, 50]}
          ticks={[7, 30, 45]}
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          label={{
            value: 'days to expiry',
            position: 'insideBottom',
            offset: -2,
            fill: colors.muted,
            fontSize: 10,
          }}
        />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(v: number) => `${v.toFixed(0)}%`}
        />
        {/* The back-month level the front IV collapses toward. */}
        <ReferenceLine
          y={iv45 * 100}
          stroke={colors.muted}
          strokeDasharray="3 3"
          strokeOpacity={0.4}
        />
        <Tooltip
          {...tooltipStyle}
          formatter={(v: number) => [`${v.toFixed(1)}%`, 'ATM IV']}
          labelFormatter={(d: number) => `${d} days`}
        />
        <Line
          type="monotone"
          dataKey="iv"
          stroke={backwardation ? colors.green : colors.muted}
          strokeWidth={2}
          dot={{ r: 4, fill: backwardation ? colors.green : colors.muted, strokeWidth: 0 }}
          activeDot={{ r: 6 }}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  );
}

// ======================================================================
// IV history — what the percentile is measured against
// ======================================================================
export function IVHistoryChart({
  series,
  currentIv,
  percentile,
}: {
  series: number[];
  currentIv: number;
  percentile: number;
}) {
  const data = series.map((iv, index) => ({ index, iv: iv * 100 }));

  if (data.length === 0) {
    return (
      <div className="flex h-[240px] items-center justify-center text-xs text-muted">
        No IV history for this symbol yet.
      </div>
    );
  }

  return (
    <ChartFrame title={`IV percentile: ${percentile.toFixed(0)}%`} height={240}>
      <AreaChart data={data} margin={{ top: 16, right: 16, bottom: 4, left: -8 }}>
        <defs>
          <linearGradient id="ivFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={colors.cyan} stopOpacity={0.28} />
            <stop offset="100%" stopColor={colors.cyan} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="index"
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          label={{
            value: 'trading days',
            position: 'insideBottom',
            offset: -2,
            fill: colors.muted,
            fontSize: 10,
          }}
        />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          width={44}
          tickFormatter={(v: number) => `${v.toFixed(0)}%`}
        />
        <ReferenceLine
          y={currentIv * 100}
          stroke={colors.amber}
          strokeDasharray="4 4"
          label={{
            value: `current ${(currentIv * 100).toFixed(0)}%`,
            fill: colors.amber,
            fontSize: 10,
            position: 'insideTopLeft',
          }}
        />
        <Tooltip
          {...tooltipStyle}
          formatter={(v: number) => [`${v.toFixed(1)}%`, 'IV']}
          labelFormatter={(i: number) => `day ${i}`}
        />
        <Area
          type="monotone"
          dataKey="iv"
          stroke={colors.cyan}
          strokeWidth={2}
          fill="url(#ivFill)"
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}

// ======================================================================
// Payoff at front expiry
// ======================================================================
export function PayoffChart({
  payoff,
  spot,
  strike,
}: {
  payoff: Array<{ underlying: number; pnl: number }>;
  spot: number;
  strike: number;
}) {
  // Split into two series so profit and loss fill in different colors. The split
  // is at zero, so vertical position already tells you which is which.
  const data = payoff.map((p) => ({
    underlying: p.underlying,
    profit: p.pnl >= 0 ? p.pnl : null,
    loss: p.pnl < 0 ? p.pnl : null,
    pnl: p.pnl,
  }));

  return (
    <ChartFrame
      title="P&L per spread at front expiry"
      legend={
        <Legend
          items={[
            { color: colors.green, label: 'profit' },
            { color: colors.red, label: 'loss' },
          ]}
        />
      }
      height={340}
    >
      <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 4 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="underlying"
          type="number"
          domain={['dataMin', 'dataMax']}
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          tickFormatter={(v: number) => `$${v.toFixed(0)}`}
        />
        <YAxis
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          width={56}
          tickFormatter={(v: number) => `$${v.toFixed(0)}`}
        />
        <ReferenceLine y={0} stroke={colors.muted} strokeOpacity={0.5} />
        {/* Spot and strike sit within half an expected move of each other, so their
            labels collide if both go on top. Anchor them to opposite ends. */}
        <ReferenceLine
          x={spot}
          stroke={colors.muted}
          strokeDasharray="4 4"
          label={{
            value: 'spot',
            fill: colors.muted,
            fontSize: 10,
            position: 'insideBottomLeft',
          }}
        />
        {Math.abs(strike - spot) > 0.01 && (
          <ReferenceLine
            x={strike}
            stroke={colors.indigo}
            strokeDasharray="2 3"
            label={{ value: 'strike', fill: colors.indigo, fontSize: 10, position: 'top' }}
          />
        )}
        <Tooltip
          {...tooltipStyle}
          formatter={(v: number) => [`$${v.toFixed(0)}`, 'P&L']}
          labelFormatter={(v: number) => `underlying $${v.toFixed(2)}`}
          filterNull
        />
        <Area
          dataKey="profit"
          stroke={colors.green}
          strokeWidth={2}
          fill={alpha.green}
          connectNulls={false}
          isAnimationActive={false}
        />
        <Area
          dataKey="loss"
          stroke={colors.red}
          strokeWidth={2}
          fill={alpha.red}
          connectNulls={false}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}

// ======================================================================
// Backtest: equity curve + P&L distribution
// ======================================================================
export function EquityChart({
  curve,
  startingCapital,
  title,
}: {
  curve: number[];
  startingCapital: number;
  title: string;
}) {
  const data = curve.map((equity, index) => ({ index, equity }));
  return (
    <ChartFrame title={title} height={230}>
      <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="index"
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          label={{
            value: 'trade #',
            position: 'insideBottom',
            offset: -2,
            fill: colors.muted,
            fontSize: 10,
          }}
        />
        <YAxis
          scale="log"
          domain={['auto', 'auto']}
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          width={64}
          tickFormatter={(v: number) => `$${Intl.NumberFormat('en', { notation: 'compact' }).format(v)}`}
        />
        <ReferenceLine y={startingCapital} stroke={colors.muted} strokeDasharray="4 4" />
        <Tooltip
          {...tooltipStyle}
          formatter={(v: number) => [`$${Math.round(v).toLocaleString()}`, 'equity']}
          labelFormatter={(i: number) => `trade ${i}`}
        />
        <Line
          type="monotone"
          dataKey="equity"
          stroke={colors.indigo}
          strokeWidth={2}
          dot={false}
          isAnimationActive={false}
        />
      </LineChart>
    </ChartFrame>
  );
}

export function PnlHistogram({
  wins,
  losses,
}: {
  wins: Array<{ x: number; count: number }>;
  losses: Array<{ x: number; count: number }>;
}) {
  // One row per bin, merged on x, so both series share an axis.
  const data = [...losses, ...wins]
    .map((b) => ({
      x: b.x,
      wins: b.x > 0 ? b.count : null,
      losses: b.x <= 0 ? b.count : null,
    }))
    .sort((a, b) => a.x - b.x);

  return (
    <ChartFrame
      title="Per-trade P&L distribution"
      legend={
        <Legend
          items={[
            { color: colors.green, label: 'wins' },
            { color: colors.red, label: 'losses' },
          ]}
        />
      }
      height={220}
    >
      <BarChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: -8 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="x"
          type="number"
          domain={['dataMin', 'dataMax']}
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          tickFormatter={(v: number) => `${v.toFixed(0)}%`}
          label={{
            value: 'P&L on debit',
            position: 'insideBottom',
            offset: -2,
            fill: colors.muted,
            fontSize: 10,
          }}
        />
        <YAxis tick={AXIS} tickLine={false} axisLine={false} width={44} />
        <ReferenceLine x={0} stroke={colors.muted} strokeOpacity={0.5} />
        <Tooltip
          {...tooltipStyle}
          formatter={(v: number, name: string) => [`${v} trades`, name]}
          labelFormatter={(v: number) => `${v.toFixed(1)}% on debit`}
          filterNull
        />
        {/* 2px gap between bars keeps adjacent bins from reading as one block. */}
        <Bar dataKey="losses" fill={colors.red} radius={[3, 3, 0, 0]} isAnimationActive={false} />
        <Bar dataKey="wins" fill={colors.green} radius={[3, 3, 0, 0]} isAnimationActive={false} />
      </BarChart>
    </ChartFrame>
  );
}

// ======================================================================
// Monte Carlo fan
// ======================================================================
export function FanChart({
  mc,
  startingCapital,
  title,
}: {
  mc: { trade_index: number[]; p5: number[]; p50: number[]; p95: number[] };
  startingCapital: number;
  title: string;
}) {
  // The band is a single range area (`[low, high]` per point), NOT two stacked
  // areas. Stacking computes its baseline from zero, which is undefined on a log
  // scale — that combination silently renders an empty chart.
  const data = mc.trade_index.map((t, i) => {
    const low = mc.p5[i] ?? 0;
    const high = mc.p95[i] ?? 0;
    return { t, band: [low, high] as [number, number], median: mc.p50[i] ?? 0, low, high };
  });

  return (
    <ChartFrame
      title={title}
      legend={
        <Legend
          items={[
            { color: colors.cyan, label: 'median' },
            { color: colors.indigo, label: '5th–95th percentile' },
          ]}
        />
      }
      height={340}
    >
      <AreaChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
        <CartesianGrid stroke={GRID} vertical={false} />
        <XAxis
          dataKey="t"
          tick={AXIS}
          tickLine={false}
          axisLine={{ stroke: GRID }}
          label={{
            value: 'trade #',
            position: 'insideBottom',
            offset: -2,
            fill: colors.muted,
            fontSize: 10,
          }}
        />
        <YAxis
          scale="log"
          domain={['auto', 'auto']}
          tick={AXIS}
          tickLine={false}
          axisLine={false}
          width={64}
          tickFormatter={(v: number) => `$${Intl.NumberFormat('en', { notation: 'compact' }).format(v)}`}
        />
        <ReferenceLine
          y={startingCapital}
          stroke={colors.muted}
          strokeDasharray="4 4"
          label={{ value: 'start', fill: colors.muted, fontSize: 10, position: 'right' }}
        />
        <Tooltip
          {...tooltipStyle}
          labelFormatter={(t: number) => `trade ${t}`}
          formatter={(value: number | [number, number], name: string) => {
            if (Array.isArray(value)) {
              return [
                `$${Math.round(value[0]).toLocaleString()} – $${Math.round(value[1]).toLocaleString()}`,
                '5th–95th pct',
              ];
            }
            return [`$${Math.round(value).toLocaleString()}`, name];
          }}
        />
        <Area
          dataKey="band"
          stroke="none"
          fill={alpha.indigo}
          isAnimationActive={false}
        />
        <Area
          dataKey="median"
          stroke={colors.cyan}
          strokeWidth={2}
          fill="none"
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}
