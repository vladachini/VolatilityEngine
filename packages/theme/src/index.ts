/**
 * Design tokens, carried over from the Streamlit dashboard's dark theme.
 *
 * Platform-neutral plain values: the web app feeds them to Tailwind/CSS variables,
 * the mobile app feeds them to React Native StyleSheet. Nothing here imports from
 * either platform, which is the whole point.
 */

export const colors = {
  // Surfaces
  bg: '#0b0f17',
  bgElevated: '#111827',
  panel: 'rgba(148,163,184,0.055)',
  panelBorder: 'rgba(148,163,184,0.14)',
  panelBorderHi: 'rgba(148,163,184,0.30)',
  grid: 'rgba(148,163,184,0.10)',

  // Text
  text: '#e2e8f0',
  textDim: '#cbd5e1',
  muted: '#94a3b8',

  // Semantic — these map to the PRD §8 green/yellow/red signal banner.
  //
  // `red` is rose-500 rather than the softer red-400 the Streamlit build used.
  // Green and red are co-plotted in the payoff chart and the P&L histogram, and
  // #34d399/#f87171 separate by only ΔE 6.5 under deuteranopia — the single most
  // common form of colorblindness, and exactly the pair a trader must not confuse.
  // #f43f5e lifts that to ΔE 12.0 (target ≥ 8) while staying legible on the dark
  // surface. Both charts also encode sign positionally (profit above the zero
  // line, wins right of zero), so color is never the only cue.
  green: '#34d399',
  amber: '#fbbf24',
  red: '#f43f5e',
  indigo: '#818cf8',
  cyan: '#22d3ee',
} as const;

/** Signal → colour. Recommend/Consider/Avoid is the PRD's traffic-light. */
export const signalColors = {
  Recommend: colors.green,
  Consider: colors.amber,
  Avoid: colors.red,
} as const;

export const toneColors = {
  good: colors.green,
  warn: colors.amber,
  bad: colors.red,
  accent: colors.indigo,
  neutral: colors.muted,
} as const;

/** Translucent fills for chart areas and pill backgrounds. */
export const alpha = {
  green: 'rgba(52,211,153,0.12)',
  amber: 'rgba(251,191,36,0.12)',
  red: 'rgba(244,63,94,0.12)',
  indigo: 'rgba(129,140,248,0.14)',
  cyan: 'rgba(34,211,238,0.07)',
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 14,
  xl: 20,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const fontSize = {
  xs: 11,
  sm: 12,
  base: 14,
  md: 16,
  lg: 20,
  xl: 26,
  hero: 34,
} as const;

export const fonts = {
  sans: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  mono: '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace',
} as const;

export type Tone = keyof typeof toneColors;
export type Signal = keyof typeof signalColors;
