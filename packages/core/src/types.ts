/**
 * Wire types — the TypeScript mirror of `apps/api/app/schemas.py`.
 *
 * Field names are snake_case to match the API exactly. Resist the urge to
 * camelCase them: a translation layer is one more place for the two sides to
 * drift, and these names come straight from the PRD's vocabulary.
 */

export type Signal = 'Recommend' | 'Consider' | 'Avoid';
export type Conviction = 'High' | 'Standard';
export type ProviderName = 'yahoo' | 'ibkr' | 'demo';
export type Tilt = 'none' | 'up' | 'down';

// ======================================================================
// Inputs
// ======================================================================
export interface MarketInputs {
  ticker: string;
  spot: number;
  /** Front-week ATM IV as a decimal (0.85 = 85%). */
  iv_near: number;
  /** ~45-day ATM IV. */
  iv_45: number;
  /** 30-day ATM IV, interpolated across expiries. */
  iv_30: number;
  /** 30-day realized volatility. */
  rv_30: number;
  /** 30-day average daily volume, in shares. */
  volume: number;
  atm_call: number;
  atm_put: number;
  /** Signed mean quarterly drift, e.g. 0.02 = +2%. */
  drift: number;
  historical_iv_series: number[];
  hist_moves: number[];
}

export interface Thresholds {
  vol_threshold: number;
  iv_rv_threshold: number;
  drift_threshold: number;
}

// ======================================================================
// Evaluation (PRD §3 + §6)
// ======================================================================
export interface GateCheck {
  label: string;
  /** Required gates drive the signal; advisory ones only affect conviction. */
  required: boolean;
  passed: boolean;
  detail: string;
}

export interface Metrics {
  term_structure_slope: number;
  iv_rv_ratio: number;
  iv_percentile: number;
  expected_move_dollars: number;
  expected_move_pct: number;
  historical_move_mean: number;
  magnitude_premium_detected: boolean;
  avg_30day_volume: number;
}

export interface EvaluateResponse {
  signal: Signal;
  conviction: Conviction | null;
  reason: string;
  checks: GateCheck[];
  metrics: Metrics;
}

// ======================================================================
// Trade structuring (PRD §4, §5, §6.4, §6.5)
// ======================================================================
export interface TradeLeg {
  leg: string;
  action: 'BUY' | 'SELL';
  strike: number;
  expiry: string;
}

export interface CalendarSpread {
  ticker: string;
  strike: number;
  tilt: Tilt;
  legs: TradeLeg[];
  rationale: string;
}

export interface PositionPlan {
  /** The hard 6% ceiling. Never exceed. */
  max_debit_allocation: number;
  /** The applied 10% Kelly suggestion — the smoother-equity default. */
  suggested_debit_allocation: number;
  full_kelly: number;
  fractional_kelly: number;
  cost_per_spread: number;
  contracts_suggested: number;
  contracts_max: number;
  estimated_cost_suggested: number;
  estimated_cost_max: number;
}

export interface ExitPlan {
  entry_debit: number;
  take_profit_low_pct: number;
  take_profit_high_pct: number;
  take_profit_low_value: number;
  take_profit_high_value: number;
  expected_iv_crush: number;
  velocity_fraction: number;
  /** Exit if front IV prints at or below this in the first 5 minutes. */
  velocity_iv_level: number;
  max_loss: number;
}

export interface PayoffPoint {
  underlying: number;
  pnl: number;
}

export interface TradePlanResponse {
  signal: Signal;
  spread: CalendarSpread | null;
  estimated_debit: number;
  debit_per_spread: number;
  position: PositionPlan;
  exits: ExitPlan | null;
  payoff: PayoffPoint[];
  note: string | null;
}

export interface SizingResponse {
  max_debit_allocation: number;
  suggested_debit_allocation: number;
  full_kelly: number;
  fractional_kelly: number;
  win_loss_ratio_b: number;
  win_rate: number;
  avg_win: number;
  avg_loss: number;
  max_portfolio_fraction: number;
}

// ======================================================================
// Validation (PRD §5, §7)
// ======================================================================
export interface RealEvent {
  iv_near: number;
  iv_far: number;
  iv_near_post: number;
  iv_far_post: number;
  realized_move: number;
}

export interface BacktestRequest {
  n_events?: number;
  trades_per_year?: number;
  starting_capital?: number;
  events?: RealEvent[];
}

export interface KellyStats {
  full_kelly: number;
  fractional_kelly: number;
  win_loss_ratio_b: number;
}

export interface HistogramBin {
  x: number;
  count: number;
}

export interface BacktestResponse {
  source: string;
  n_trades: number;
  win_rate: number;
  avg_win: number;
  avg_loss: number;
  profit_factor: number;
  expectancy: number;
  total_return: number;
  cagr: number;
  n_years: number;
  max_drawdown: number;
  sharpe_per_trade: number;
  sharpe_annual: number;
  empirical_kelly: KellyStats;
  equity_curve: number[];
  win_histogram: HistogramBin[];
  loss_histogram: HistogramBin[];
  prd_reference: Record<string, number>;
}

export interface MonteCarloRequest {
  starting_capital?: number;
  win_rate?: number;
  avg_win?: number;
  avg_loss?: number;
  sizing_fraction?: number;
  n_trades?: number;
  n_paths?: number;
  seed?: number;
}

export interface MonteCarloResponse {
  trade_index: number[];
  p5: number[];
  p50: number[];
  p95: number[];
  /** Probability a path ever draws down ≥50% from its peak. */
  risk_of_ruin: number;
  median_final_equity: number;
  prob_below_start: number;
  n_paths: number;
  n_trades: number;
}

// ======================================================================
// Market data + scanner
// ======================================================================
export interface QuoteMeta {
  source: string;
  atm_strike?: number | null;
  near_expiry?: string | null;
  exp_45?: string | null;
  days_to_near?: number | null;
  days_to_45leg?: number | null;
  next_earnings?: string | null;
  iv_history_proxy?: string | null;
  market_data_type?: number | null;
  cached: boolean;
}

export interface QuoteResponse {
  inputs: MarketInputs;
  meta: QuoteMeta;
}

export interface ScanRequest {
  symbols: string[];
  thresholds?: Thresholds;
  provider?: ProviderName;
}

export interface ScanRow {
  ticker: string;
  signal: Signal;
  conviction: Conviction | null;
  slope: number;
  iv_rv: number;
  iv_percentile: number;
  expected_move_pct: number;
  adv_millions: number;
  next_earnings: string | null;
}

export interface ScanResponse {
  rows: ScanRow[];
  errors: string[];
}

export interface ProviderInfo {
  available: boolean;
  connected?: boolean;
  realtime: boolean;
  notes: string;
}

export type ProvidersResponse = Record<ProviderName, ProviderInfo>;

// ======================================================================
// Persistence
// ======================================================================
export interface WatchlistItem {
  id: number;
  symbol: string;
  note: string | null;
}

export interface SavedPlan {
  id: number;
  ticker: string;
  signal: Signal;
  conviction: Conviction | null;
  strike: number;
  debit_per_spread: number;
  contracts: number;
  portfolio_value: number;
  snapshot: Record<string, unknown>;
  created_at: string;
}

export interface SavedPlanCreate {
  ticker: string;
  signal: Signal;
  conviction?: Conviction | null;
  strike: number;
  debit_per_spread: number;
  contracts: number;
  portfolio_value: number;
  snapshot?: Record<string, unknown>;
}

export interface IVSnapshotPoint {
  date: string;
  iv_30: number;
  iv_near: number | null;
  iv_45: number | null;
  rv_30: number | null;
}

export interface IVHistoryResponse {
  symbol: string;
  points: IVSnapshotPoint[];
  source: 'snapshots' | 'proxy';
  note: string;
}

export interface HealthResponse {
  status: string;
  environment: string;
  database: { configured: boolean; reachable: boolean; error?: string };
  ibkr: {
    enabled: boolean;
    connected: boolean;
    host: string;
    port: number;
    market_data_type: number;
    realtime: boolean;
  };
  auth_required: boolean;
}
