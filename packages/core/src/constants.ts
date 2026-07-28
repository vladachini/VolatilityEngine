/**
 * Strategy constants mirrored from `volatility_engine/engine.py` for display only.
 *
 * Nothing here participates in a calculation — every number the user acts on comes
 * from the API. These exist so labels can say "need ≥ 70%" without a round trip.
 * If you find yourself computing with one of these, call the API instead.
 */

export const MAX_PORTFOLIO_FRACTION = 0.06; // hard debit ceiling (PRD §5)
export const KELLY_MULTIPLIER = 0.1; // fractional Kelly multiplier (PRD §5)
export const IV_PERCENTILE_FLOOR = 70; // Recommend gate (PRD §6.1)
export const EM_STRADDLE_MULT = 0.85; // EM ≈ 0.85 × straddle (PRD §6.2)
export const MAGNITUDE_PREMIUM_MULT = 1.25; // EM vs hist move (PRD §6.3)
export const TAKE_PROFIT_BAND: readonly [number, number] = [0.25, 0.35]; // PRD §6.5
export const VELOCITY_CRUSH_FRACTION = 0.8; // PRD §6.5
export const T_NEAR_DAYS = 7;
export const T_FAR_DAYS = 37;
export const CONTRACT_MULTIPLIER = 100;

/** PRD reference stats from the 72,500-event backtest. */
export const PRD_STATS = {
  win_rate: 0.62,
  avg_win: 0.45,
  avg_loss: 0.35,
} as const;

export const DEFAULT_WATCHLIST = [
  'AAPL',
  'MSFT',
  'NVDA',
  'AMZN',
  'GOOGL',
  'META',
  'TSLA',
  'AMD',
];

export const REAL_EVENT_COLUMNS = [
  'iv_near',
  'iv_far',
  'iv_near_post',
  'iv_far_post',
  'realized_move',
] as const;

export const DISCLAIMER =
  'Educational tool — not investment advice. Verify every option quote with your broker before trading.';
