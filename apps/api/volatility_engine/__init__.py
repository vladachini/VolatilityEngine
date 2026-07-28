"""
Volatility Engine — strategy core for the earnings IV-crush Long Calendar Spread.

This package is the single source of truth for the strategy math (PRD v3.1). It is
transport-agnostic: the FastAPI layer in `app/` serves it to the Next.js web app and
the Expo mobile app, and it stays importable on its own for tests and CLI runs.
"""
from .backtest import BacktestConfig, run_backtest, simulate_calendar_trade
from .engine import (
    DRIFT_THRESHOLD,
    EM_STRADDLE_MULT,
    HISTORICAL_AVG_LOSS,
    HISTORICAL_AVG_WIN,
    HISTORICAL_LOSS_RATE,
    HISTORICAL_WIN_RATE,
    IV_PERCENTILE_FLOOR,
    KELLY_MULTIPLIER,
    MAGNITUDE_PREMIUM_MULT,
    MAX_PORTFOLIO_FRACTION,
    T_FAR_DAYS,
    T_NEAR_DAYS,
    TAKE_PROFIT_BAND,
    VELOCITY_CRUSH_FRACTION,
    VolatilityEngine,
    bs_call,
)

__all__ = [
    "BacktestConfig",
    "DRIFT_THRESHOLD",
    "EM_STRADDLE_MULT",
    "HISTORICAL_AVG_LOSS",
    "HISTORICAL_AVG_WIN",
    "HISTORICAL_LOSS_RATE",
    "HISTORICAL_WIN_RATE",
    "IV_PERCENTILE_FLOOR",
    "KELLY_MULTIPLIER",
    "MAGNITUDE_PREMIUM_MULT",
    "MAX_PORTFOLIO_FRACTION",
    "T_FAR_DAYS",
    "T_NEAR_DAYS",
    "TAKE_PROFIT_BAND",
    "VELOCITY_CRUSH_FRACTION",
    "VolatilityEngine",
    "bs_call",
    "run_backtest",
    "simulate_calendar_trade",
]
