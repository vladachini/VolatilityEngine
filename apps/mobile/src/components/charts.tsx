/**
 * Charts for React Native, drawn directly with react-native-svg.
 *
 * Deliberately no charting library: the four shapes this app needs (line, area,
 * band, histogram) are a few dozen lines of path math each, and every RN charting
 * package is either unmaintained, huge, or wraps a WebView. Building them here
 * keeps the bundle small and the visual language identical to the web app.
 *
 * Same conventions as the web charts: 2px strokes, recessive grid, a legend
 * whenever there are ≥2 series, and sign encoded positionally so color is never
 * the only cue.
 */

import { alpha, colors, fontSize, spacing } from '@volatility/theme';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

const PADDING = { top: 16, right: 14, bottom: 26, left: 46 };

type Scale = (value: number) => number;

function makeScale(dMin: number, dMax: number, rMin: number, rMax: number): Scale {
  const span = dMax - dMin || 1;
  return (v) => rMin + ((v - dMin) / span) * (rMax - rMin);
}

function makeLogScale(dMin: number, dMax: number, rMin: number, rMax: number): Scale {
  const lo = Math.log10(Math.max(dMin, 1e-9));
  const hi = Math.log10(Math.max(dMax, 1e-9));
  const span = hi - lo || 1;
  return (v) => rMin + ((Math.log10(Math.max(v, 1e-9)) - lo) / span) * (rMax - rMin);
}

function linePath(points: Array<[number, number]>): string {
  if (points.length === 0) return '';
  return points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`)
    .join(' ');
}

function compact(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(v / 1e3).toFixed(0)}K`;
  return v.toFixed(0);
}

function ChartFrame({
  title,
  legend,
  height,
  children,
  footnote,
}: {
  title?: string;
  legend?: Array<{ color: string; label: string }>;
  height: number;
  children: React.ReactNode;
  footnote?: string;
}) {
  return (
    <View>
      {title ? <Text style={s.title}>{title}</Text> : null}
      {legend && legend.length > 1 ? (
        <View style={s.legend}>
          {legend.map((item) => (
            <View key={item.label} style={s.legendItem}>
              <View style={[s.legendDot, { backgroundColor: item.color }]} />
              <Text style={s.legendLabel}>{item.label}</Text>
            </View>
          ))}
        </View>
      ) : null}
      <View style={{ height }} onStartShouldSetResponder={() => false}>
        {children}
      </View>
      {footnote ? <Text style={s.footnote}>{footnote}</Text> : null}
    </View>
  );
}

/** Measures its own width so the SVG can size to the container. */
function Responsive({
  height,
  render,
}: {
  height: number;
  render: (width: number, height: number) => React.ReactNode;
}) {
  const [width, setWidth] = useState(0);
  return (
    <View
      style={{ height }}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      {width > 0 ? render(width, height) : null}
    </View>
  );
}

function GridLines({
  ticks,
  scale,
  width,
  format,
}: {
  ticks: number[];
  scale: Scale;
  width: number;
  format: (v: number) => string;
}) {
  return (
    <>
      {ticks.map((t) => {
        const y = scale(t);
        return (
          <>
            <Line
              key={`g${t}`}
              x1={PADDING.left}
              x2={width - PADDING.right}
              y1={y}
              y2={y}
              stroke={colors.grid}
              strokeWidth={1}
            />
            <SvgText
              key={`l${t}`}
              x={PADDING.left - 6}
              y={y + 3.5}
              fill={colors.muted}
              fontSize={9}
              textAnchor="end"
            >
              {format(t)}
            </SvgText>
          </>
        );
      })}
    </>
  );
}

function niceTicks(min: number, max: number, count = 4): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return [min];
  const step = (max - min) / count;
  return Array.from({ length: count + 1 }, (_, i) => min + step * i);
}

/**
 * Ticks for a log axis, snapped to decade boundaries (1K, 10K, 100K…) with a
 * half-decade in between when the range is short.
 *
 * Stepping by `min * 10^i` instead would anchor the ladder to whatever arbitrary
 * value the data starts at and, over a 1.5-decade range, yield two labels.
 */
function logTicks(min: number, max: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || min <= 0 || max <= min) {
    return [min, max].filter((v) => Number.isFinite(v) && v > 0);
  }
  const lo = Math.floor(Math.log10(min));
  const hi = Math.ceil(Math.log10(max));
  const ticks: number[] = [];
  for (let e = lo; e <= hi; e++) {
    for (const m of [1, 3]) {
      const v = m * 10 ** e;
      if (v >= min && v <= max) ticks.push(v);
    }
  }
  return ticks.length >= 2 ? ticks : [min, max];
}

// ======================================================================
// IV term structure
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
  const pts = [
    { d: nearDays, iv: ivNear * 100 },
    { d: 30, iv: iv30 * 100 },
    { d: 45, iv: iv45 * 100 },
  ];
  const backwardation = slope > 0;
  const stroke = backwardation ? colors.green : colors.muted;

  return (
    <ChartFrame
      title={backwardation ? 'Backwardation — front IV elevated' : 'Contango / flat'}
      height={190}
      footnote="Backwardation means the front-week IV is bid up ahead of the print — that premium is what a calendar harvests."
    >
      <Responsive
        height={190}
        render={(w, h) => {
          const maxIv = Math.max(...pts.map((p) => p.iv)) * 1.15;
          const x = makeScale(2, 50, PADDING.left, w - PADDING.right);
          const y = makeScale(0, maxIv, h - PADDING.bottom, PADDING.top);
          const path = linePath(pts.map((p) => [x(p.d), y(p.iv)]));

          return (
            <Svg width={w} height={h}>
              <GridLines
                ticks={niceTicks(0, maxIv)}
                scale={y}
                width={w}
                format={(v) => `${v.toFixed(0)}%`}
              />
              {/* The back-month level the front IV collapses toward. */}
              <Line
                x1={PADDING.left}
                x2={w - PADDING.right}
                y1={y(iv45 * 100)}
                y2={y(iv45 * 100)}
                stroke={colors.muted}
                strokeDasharray="3,3"
                strokeOpacity={0.45}
                strokeWidth={1}
              />
              <Path d={path} stroke={stroke} strokeWidth={2} fill="none" />
              {pts.map((p) => (
                <Circle key={p.d} cx={x(p.d)} cy={y(p.iv)} r={4.5} fill={stroke} />
              ))}
              {pts.map((p) => (
                <SvgText
                  key={`t${p.d}`}
                  x={x(p.d)}
                  y={h - PADDING.bottom + 14}
                  fill={colors.muted}
                  fontSize={9}
                  textAnchor="middle"
                >
                  {p.d}d
                </SvgText>
              ))}
              {/* Direct labels: only 3 points, so every one gets a value. */}
              {pts.map((p) => (
                <SvgText
                  key={`v${p.d}`}
                  x={x(p.d)}
                  y={y(p.iv) - 9}
                  fill={colors.textDim}
                  fontSize={9}
                  textAnchor="middle"
                >
                  {p.iv.toFixed(0)}%
                </SvgText>
              ))}
            </Svg>
          );
        }}
      />
    </ChartFrame>
  );
}

// ======================================================================
// IV history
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
  if (series.length === 0) {
    return (
      <View style={s.empty}>
        <Text style={s.emptyText}>No IV history for this symbol yet.</Text>
      </View>
    );
  }

  return (
    <ChartFrame title={`IV percentile: ${percentile.toFixed(0)}%`} height={190}>
      <Responsive
        height={190}
        render={(w, h) => {
          const vals = series.map((v) => v * 100);
          const lo = Math.min(...vals, currentIv * 100) * 0.9;
          const hi = Math.max(...vals, currentIv * 100) * 1.1;
          const x = makeScale(0, vals.length - 1, PADDING.left, w - PADDING.right);
          const y = makeScale(lo, hi, h - PADDING.bottom, PADDING.top);
          const pts: Array<[number, number]> = vals.map((v, i) => [x(i), y(v)]);
          const area = `${linePath(pts)} L${x(vals.length - 1)},${h - PADDING.bottom} L${x(0)},${h - PADDING.bottom} Z`;

          return (
            <Svg width={w} height={h}>
              <GridLines
                ticks={niceTicks(lo, hi)}
                scale={y}
                width={w}
                format={(v) => `${v.toFixed(0)}%`}
              />
              <Path d={area} fill={alpha.cyan} />
              <Path d={linePath(pts)} stroke={colors.cyan} strokeWidth={2} fill="none" />
              <Line
                x1={PADDING.left}
                x2={w - PADDING.right}
                y1={y(currentIv * 100)}
                y2={y(currentIv * 100)}
                stroke={colors.amber}
                strokeDasharray="4,4"
                strokeWidth={1.5}
              />
              <SvgText
                x={PADDING.left + 4}
                y={y(currentIv * 100) - 5}
                fill={colors.amber}
                fontSize={9}
              >
                {`current ${(currentIv * 100).toFixed(0)}%`}
              </SvgText>
            </Svg>
          );
        }}
      />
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
  if (payoff.length === 0) return null;

  return (
    <ChartFrame
      title="P&L per spread at front expiry"
      legend={[
        { color: colors.green, label: 'profit' },
        { color: colors.red, label: 'loss' },
      ]}
      height={230}
      footnote="The tent peaks at the strike — a calendar wants the underlying to sit still. Profit is above the zero line, loss below."
    >
      <Responsive
        height={230}
        render={(w, h) => {
          const xs = payoff.map((p) => p.underlying);
          const ys = payoff.map((p) => p.pnl);
          const yLo = Math.min(...ys) * 1.15;
          const yHi = Math.max(...ys) * 1.15;
          const x = makeScale(Math.min(...xs), Math.max(...xs), PADDING.left, w - PADDING.right);
          const y = makeScale(yLo, yHi, h - PADDING.bottom, PADDING.top);
          const zeroY = y(0);

          // Split at the zero crossing so each side fills in its own color.
          const segments: Array<{ pts: Array<[number, number]>; positive: boolean }> = [];
          let current: Array<[number, number]> = [];
          let sign = ys[0]! >= 0;
          payoff.forEach((p) => {
            const positive = p.pnl >= 0;
            if (positive !== sign && current.length > 0) {
              segments.push({ pts: current, positive: sign });
              current = [];
              sign = positive;
            }
            current.push([x(p.underlying), y(p.pnl)]);
          });
          if (current.length > 0) segments.push({ pts: current, positive: sign });

          return (
            <Svg width={w} height={h}>
              <GridLines
                ticks={niceTicks(yLo, yHi)}
                scale={y}
                width={w}
                format={(v) => `$${compact(v)}`}
              />
              {segments.map((seg, i) => {
                const first = seg.pts[0]!;
                const last = seg.pts[seg.pts.length - 1]!;
                const fillPath = `${linePath(seg.pts)} L${last[0]},${zeroY} L${first[0]},${zeroY} Z`;
                const color = seg.positive ? colors.green : colors.red;
                return (
                  <>
                    <Path
                      key={`f${i}`}
                      d={fillPath}
                      fill={seg.positive ? alpha.green : alpha.red}
                    />
                    <Path
                      key={`s${i}`}
                      d={linePath(seg.pts)}
                      stroke={color}
                      strokeWidth={2}
                      fill="none"
                    />
                  </>
                );
              })}
              <Line
                x1={PADDING.left}
                x2={w - PADDING.right}
                y1={zeroY}
                y2={zeroY}
                stroke={colors.muted}
                strokeOpacity={0.5}
                strokeWidth={1}
              />
              {/* spot and strike labels anchor to opposite ends so they never
                  collide when the strike tilt puts them close together. */}
              <Line
                x1={x(spot)}
                x2={x(spot)}
                y1={PADDING.top}
                y2={h - PADDING.bottom}
                stroke={colors.muted}
                strokeDasharray="4,4"
                strokeWidth={1}
              />
              <SvgText
                x={x(spot)}
                y={h - PADDING.bottom - 4}
                fill={colors.muted}
                fontSize={9}
                textAnchor="middle"
              >
                spot
              </SvgText>
              {Math.abs(strike - spot) > 0.01 && (
                <>
                  <Line
                    x1={x(strike)}
                    x2={x(strike)}
                    y1={PADDING.top}
                    y2={h - PADDING.bottom}
                    stroke={colors.indigo}
                    strokeDasharray="2,3"
                    strokeWidth={1}
                  />
                  <SvgText
                    x={x(strike)}
                    y={PADDING.top - 4}
                    fill={colors.indigo}
                    fontSize={9}
                    textAnchor="middle"
                  >
                    strike
                  </SvgText>
                </>
              )}
              <SvgText
                x={PADDING.left}
                y={h - 4}
                fill={colors.muted}
                fontSize={9}
              >
                {`$${Math.min(...xs).toFixed(0)}`}
              </SvgText>
              <SvgText
                x={w - PADDING.right}
                y={h - 4}
                fill={colors.muted}
                fontSize={9}
                textAnchor="end"
              >
                {`$${Math.max(...xs).toFixed(0)}`}
              </SvgText>
            </Svg>
          );
        }}
      />
    </ChartFrame>
  );
}

// ======================================================================
// Equity curve (log)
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
  if (curve.length < 2) return null;

  return (
    <ChartFrame title={title} height={200}>
      <Responsive
        height={200}
        render={(w, h) => {
          const lo = Math.min(...curve, startingCapital) * 0.9;
          const hi = Math.max(...curve, startingCapital) * 1.1;
          const x = makeScale(0, curve.length - 1, PADDING.left, w - PADDING.right);
          const y = makeLogScale(lo, hi, h - PADDING.bottom, PADDING.top);
          const pts: Array<[number, number]> = curve.map((v, i) => [x(i), y(v)]);

          // Log-spaced ticks: a linear split would bunch them all at the top.
          const ticks = logTicks(lo, hi);

          return (
            <Svg width={w} height={h}>
              <GridLines ticks={ticks} scale={y} width={w} format={(v) => `$${compact(v)}`} />
              <Line
                x1={PADDING.left}
                x2={w - PADDING.right}
                y1={y(startingCapital)}
                y2={y(startingCapital)}
                stroke={colors.muted}
                strokeDasharray="4,4"
                strokeOpacity={0.5}
                strokeWidth={1}
              />
              <Path d={linePath(pts)} stroke={colors.indigo} strokeWidth={2} fill="none" />
            </Svg>
          );
        }}
      />
    </ChartFrame>
  );
}

// ======================================================================
// P&L histogram
// ======================================================================
export function PnlHistogram({
  wins,
  losses,
}: {
  wins: Array<{ x: number; count: number }>;
  losses: Array<{ x: number; count: number }>;
}) {
  const all = [...losses, ...wins];
  if (all.length === 0) return null;

  return (
    <ChartFrame
      title="Per-trade P&L distribution"
      legend={[
        { color: colors.green, label: 'wins' },
        { color: colors.red, label: 'losses' },
      ]}
      height={190}
      footnote="Wins sit right of zero, losses left — the split is positional, not just colored."
    >
      <Responsive
        height={190}
        render={(w, h) => {
          const xs = all.map((b) => b.x);
          const maxCount = Math.max(...all.map((b) => b.count));
          const x = makeScale(Math.min(...xs), Math.max(...xs), PADDING.left, w - PADDING.right);
          const y = makeScale(0, maxCount, h - PADDING.bottom, PADDING.top);
          // 2px gap keeps adjacent bins from reading as one solid block.
          const barWidth = Math.max(
            1.5,
            (w - PADDING.left - PADDING.right) / Math.max(all.length, 1) - 2,
          );

          return (
            <Svg width={w} height={h}>
              <GridLines
                ticks={niceTicks(0, maxCount, 3)}
                scale={y}
                width={w}
                format={(v) => v.toFixed(0)}
              />
              {all.map((bin, i) => (
                <Rect
                  key={`${bin.x}-${i}`}
                  x={x(bin.x) - barWidth / 2}
                  y={y(bin.count)}
                  width={barWidth}
                  height={Math.max(0, h - PADDING.bottom - y(bin.count))}
                  fill={bin.x > 0 ? colors.green : colors.red}
                  rx={1.5}
                />
              ))}
              <Line
                x1={x(0)}
                x2={x(0)}
                y1={PADDING.top}
                y2={h - PADDING.bottom}
                stroke={colors.muted}
                strokeOpacity={0.5}
                strokeWidth={1}
              />
              <SvgText x={PADDING.left} y={h - 4} fill={colors.muted} fontSize={9}>
                {`${Math.min(...xs).toFixed(0)}%`}
              </SvgText>
              <SvgText
                x={w - PADDING.right}
                y={h - 4}
                fill={colors.muted}
                fontSize={9}
                textAnchor="end"
              >
                {`${Math.max(...xs).toFixed(0)}%`}
              </SvgText>
            </Svg>
          );
        }}
      />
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
  if (mc.trade_index.length < 2) return null;

  return (
    <ChartFrame
      title={title}
      legend={[
        { color: colors.cyan, label: 'median' },
        { color: colors.indigo, label: '5th–95th pct' },
      ]}
      height={240}
    >
      <Responsive
        height={240}
        render={(w, h) => {
          const lo = Math.min(...mc.p5, startingCapital) * 0.9;
          const hi = Math.max(...mc.p95, startingCapital) * 1.1;
          const x = makeScale(0, mc.trade_index.length - 1, PADDING.left, w - PADDING.right);
          const y = makeLogScale(lo, hi, h - PADDING.bottom, PADDING.top);

          const upper: Array<[number, number]> = mc.p95.map((v, i) => [x(i), y(v)]);
          const lower: Array<[number, number]> = mc.p5.map((v, i) => [x(i), y(v)]);
          // The band is one closed path: up the 95th, back down the 5th.
          const band = `${linePath(upper)} ${linePath([...lower].reverse()).replace('M', 'L')} Z`;
          const median = linePath(mc.p50.map((v, i) => [x(i), y(v)]));

          const ticks = logTicks(lo, hi);

          return (
            <Svg width={w} height={h}>
              <GridLines ticks={ticks} scale={y} width={w} format={(v) => `$${compact(v)}`} />
              <Path d={band} fill={alpha.indigo} />
              <Line
                x1={PADDING.left}
                x2={w - PADDING.right}
                y1={y(startingCapital)}
                y2={y(startingCapital)}
                stroke={colors.muted}
                strokeDasharray="4,4"
                strokeOpacity={0.5}
                strokeWidth={1}
              />
              <Path d={median} stroke={colors.cyan} strokeWidth={2} fill="none" />
            </Svg>
          );
        }}
      />
    </ChartFrame>
  );
}

const s = StyleSheet.create({
  title: { color: colors.textDim, fontSize: fontSize.sm, fontWeight: '600' },
  legend: { flexDirection: 'row', gap: spacing.md, marginTop: 4, marginBottom: 2 },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendLabel: { color: colors.muted, fontSize: fontSize.xs },
  footnote: { color: colors.muted, fontSize: fontSize.xs, lineHeight: 15, marginTop: 6 },
  empty: { height: 150, alignItems: 'center', justifyContent: 'center' },
  emptyText: { color: colors.muted, fontSize: fontSize.sm },
});
