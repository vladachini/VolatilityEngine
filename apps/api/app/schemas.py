"""
Pydantic request/response models — the wire contract shared by the web and mobile
clients. `packages/core/src/types.ts` mirrors this file; keep them in sync.

Field names stay snake_case end to end so there is no translation layer to drift.
"""
from __future__ import annotations

from typing import Any, Dict, List, Literal, Optional

from pydantic import BaseModel, Field

from volatility_engine import (
    DRIFT_THRESHOLD,
    HISTORICAL_AVG_LOSS,
    HISTORICAL_AVG_WIN,
    HISTORICAL_WIN_RATE,
    MAX_PORTFOLIO_FRACTION,
)

Signal = Literal["Recommend", "Consider", "Avoid"]
Conviction = Literal["High", "Standard"]
ProviderName = Literal["yahoo", "ibkr", "demo"]


# ======================================================================
# Inputs
# ======================================================================
class MarketInputs(BaseModel):
    """The options-chain & volatility inputs the engine evaluates."""

    ticker: str = "DEMO"
    spot: float = Field(150.0, ge=0)
    iv_near: float = Field(0.85, ge=0, description="Front-week ATM IV (decimal, 0.85 = 85%)")
    iv_45: float = Field(0.55, ge=0, description="~45-day ATM IV")
    iv_30: float = Field(0.70, ge=0, description="30-day ATM IV (interpolated)")
    rv_30: float = Field(0.45, ge=0, description="30-day realized volatility")
    volume: int = Field(4_500_000, ge=0, description="30-day average daily volume, shares")
    atm_call: float = Field(4.20, ge=0, description="Front-week ATM call price")
    atm_put: float = Field(3.90, ge=0, description="Front-week ATM put price")
    drift: float = Field(0.018, description="Signed mean quarterly drift, e.g. 0.02 = +2%")
    historical_iv_series: List[float] = Field(default_factory=list, max_length=2000)
    hist_moves: List[float] = Field(default_factory=list, max_length=64)


class Thresholds(BaseModel):
    """Signal gates the user can tune (sidebar in the Streamlit original)."""

    vol_threshold: int = Field(1_000_000, ge=0)
    iv_rv_threshold: float = Field(1.2, ge=0)
    drift_threshold: float = Field(DRIFT_THRESHOLD, ge=0)


class EvaluateRequest(BaseModel):
    inputs: MarketInputs = Field(default_factory=MarketInputs)
    thresholds: Thresholds = Field(default_factory=Thresholds)


# ======================================================================
# Evaluation output (PRD §3 + §6)
# ======================================================================
class GateCheck(BaseModel):
    label: str
    required: bool
    passed: bool
    detail: str


class Metrics(BaseModel):
    term_structure_slope: float
    iv_rv_ratio: float
    iv_percentile: float
    expected_move_dollars: float
    expected_move_pct: float
    historical_move_mean: float
    magnitude_premium_detected: bool
    avg_30day_volume: int


class EvaluateResponse(BaseModel):
    signal: Signal
    conviction: Optional[Conviction]
    reason: str
    checks: List[GateCheck]
    metrics: Metrics


# ======================================================================
# Trade structuring (PRD §4, §5, §6.4, §6.5)
# ======================================================================
class TradeLeg(BaseModel):
    leg: str
    action: Literal["BUY", "SELL"]
    strike: float
    expiry: str


class CalendarSpread(BaseModel):
    ticker: str
    strike: float
    tilt: Literal["none", "up", "down"]
    legs: List[TradeLeg]
    rationale: str


class PositionPlan(BaseModel):
    max_debit_allocation: float
    suggested_debit_allocation: float
    full_kelly: float
    fractional_kelly: float
    cost_per_spread: float
    contracts_suggested: int
    contracts_max: int
    estimated_cost_suggested: float
    estimated_cost_max: float


class ExitPlan(BaseModel):
    entry_debit: float
    take_profit_low_pct: float
    take_profit_high_pct: float
    take_profit_low_value: float
    take_profit_high_value: float
    expected_iv_crush: float
    velocity_fraction: float
    velocity_iv_level: float
    max_loss: float


class PayoffPoint(BaseModel):
    underlying: float
    pnl: float


class TradePlanRequest(BaseModel):
    inputs: MarketInputs = Field(default_factory=MarketInputs)
    thresholds: Thresholds = Field(default_factory=Thresholds)
    portfolio_value: float = Field(100_000.0, gt=0)
    # Override the Black-Scholes estimate with the broker's real quote.
    debit_per_spread: Optional[float] = Field(None, ge=0)
    payoff_points: int = Field(121, ge=21, le=501)


class TradePlanResponse(BaseModel):
    signal: Signal
    spread: Optional[CalendarSpread]
    estimated_debit: float
    debit_per_spread: float
    position: PositionPlan
    exits: Optional[ExitPlan]
    payoff: List[PayoffPoint]
    note: Optional[str] = None


class SizingResponse(BaseModel):
    """PRD §5 sizing, independent of whether a trade is structured."""

    max_debit_allocation: float
    suggested_debit_allocation: float
    full_kelly: float
    fractional_kelly: float
    win_loss_ratio_b: float
    win_rate: float = HISTORICAL_WIN_RATE
    avg_win: float = HISTORICAL_AVG_WIN
    avg_loss: float = HISTORICAL_AVG_LOSS
    max_portfolio_fraction: float = MAX_PORTFOLIO_FRACTION


# ======================================================================
# Backtest (PRD §5/§7)
# ======================================================================
REAL_EVENT_COLS = ["iv_near", "iv_far", "iv_near_post", "iv_far_post", "realized_move"]


class RealEvent(BaseModel):
    iv_near: float
    iv_far: float
    iv_near_post: float
    iv_far_post: float
    realized_move: float


class BacktestRequest(BaseModel):
    n_events: int = Field(2000, ge=200, le=5000)
    trades_per_year: int = Field(50, ge=10, le=100)
    starting_capital: float = Field(100_000.0, gt=0)
    # When supplied, the synthetic universe is ignored and these events are priced.
    events: Optional[List[RealEvent]] = Field(None, max_length=20_000)


class KellyStats(BaseModel):
    full_kelly: float
    fractional_kelly: float
    win_loss_ratio_b: float


class HistogramBin(BaseModel):
    x: float
    count: int


class BacktestResponse(BaseModel):
    source: str
    n_trades: int
    win_rate: float
    avg_win: float
    avg_loss: float
    profit_factor: float
    expectancy: float
    total_return: float
    cagr: float
    n_years: float
    max_drawdown: float
    sharpe_per_trade: float
    sharpe_annual: float
    empirical_kelly: KellyStats
    equity_curve: List[float]
    win_histogram: List[HistogramBin]
    loss_histogram: List[HistogramBin]
    prd_reference: Dict[str, float]


# ======================================================================
# Monte Carlo (PRD §7)
# ======================================================================
class MonteCarloRequest(BaseModel):
    starting_capital: float = Field(100_000.0, gt=0)
    win_rate: float = Field(HISTORICAL_WIN_RATE, gt=0, lt=1)
    avg_win: float = Field(HISTORICAL_AVG_WIN, gt=0)
    avg_loss: float = Field(HISTORICAL_AVG_LOSS, gt=0)
    sizing_fraction: float = Field(MAX_PORTFOLIO_FRACTION, gt=0, le=1)
    n_trades: int = Field(500, ge=50, le=1000)
    n_paths: int = Field(1000, ge=100, le=5000)
    seed: int = 42


class MonteCarloResponse(BaseModel):
    trade_index: List[int]
    p5: List[float]
    p50: List[float]
    p95: List[float]
    risk_of_ruin: float
    median_final_equity: float
    prob_below_start: float
    n_paths: int
    n_trades: int


# ======================================================================
# Market data + scanner
# ======================================================================
class QuoteMeta(BaseModel):
    source: str
    atm_strike: Optional[float] = None
    near_expiry: Optional[str] = None
    exp_45: Optional[str] = None
    days_to_near: Optional[int] = None
    days_to_45leg: Optional[int] = None
    next_earnings: Optional[str] = None
    iv_history_proxy: Optional[str] = None
    market_data_type: Optional[int] = None
    cached: bool = False


class QuoteResponse(BaseModel):
    """A provider fetch, shaped so it can seed MarketInputs directly."""

    inputs: MarketInputs
    meta: QuoteMeta


class ScanRequest(BaseModel):
    symbols: List[str] = Field(..., min_length=1, max_length=50)
    thresholds: Thresholds = Field(default_factory=Thresholds)
    provider: ProviderName = "yahoo"


class ScanRow(BaseModel):
    ticker: str
    signal: Signal
    conviction: Optional[Conviction]
    slope: float
    iv_rv: float
    iv_percentile: float
    expected_move_pct: float
    adv_millions: float
    next_earnings: Optional[str]


class ScanResponse(BaseModel):
    rows: List[ScanRow]
    errors: List[str]


# ======================================================================
# Persistence: watchlists, saved plans, IV snapshots
# ======================================================================
class WatchlistItem(BaseModel):
    id: int
    symbol: str
    note: Optional[str] = None


class WatchlistCreate(BaseModel):
    symbol: str = Field(..., min_length=1, max_length=12)
    note: Optional[str] = Field(None, max_length=280)


class SavedPlan(BaseModel):
    id: int
    ticker: str
    signal: Signal
    conviction: Optional[Conviction]
    strike: float
    debit_per_spread: float
    contracts: int
    portfolio_value: float
    snapshot: Dict[str, Any]
    created_at: str


class SavedPlanCreate(BaseModel):
    ticker: str
    signal: Signal
    conviction: Optional[Conviction] = None
    strike: float
    debit_per_spread: float
    contracts: int
    portfolio_value: float
    snapshot: Dict[str, Any] = Field(default_factory=dict)


class IVSnapshotPoint(BaseModel):
    date: str
    iv_30: float
    iv_near: Optional[float] = None
    iv_45: Optional[float] = None
    rv_30: Optional[float] = None


class IVHistoryResponse(BaseModel):
    symbol: str
    points: List[IVSnapshotPoint]
    source: Literal["snapshots", "proxy"]
    note: str
