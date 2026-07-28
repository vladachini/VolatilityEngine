"""Strategy validation: the Black-Scholes backtest and the Monte Carlo module."""
from __future__ import annotations

import asyncio
import csv
import io
from typing import List, Optional

import numpy as np
import pandas as pd
from fastapi import APIRouter, File, HTTPException, UploadFile

from volatility_engine import BacktestConfig, VolatilityEngine, run_backtest

from ..schemas import (
    REAL_EVENT_COLS,
    BacktestRequest,
    BacktestResponse,
    HistogramBin,
    KellyStats,
    MonteCarloRequest,
    MonteCarloResponse,
    RealEvent,
)

router = APIRouter(prefix="/validation", tags=["validation"])

MAX_CSV_BYTES = 5 * 1024 * 1024
HIST_BINS = 40


def _histogram(values: np.ndarray, bins: int = HIST_BINS) -> List[HistogramBin]:
    """Bin P&L percentages for the client to render without shipping every trade."""
    if values.size == 0:
        return []
    counts, edges = np.histogram(values, bins=bins)
    centers = (edges[:-1] + edges[1:]) / 2.0
    return [
        HistogramBin(x=float(c), count=int(n))
        for c, n in zip(centers, counts)
        if n > 0
    ]


def _to_response(result: dict, source: str) -> BacktestResponse:
    pnl = result["pnl_pct"] * 100.0
    return BacktestResponse(
        source=source,
        n_trades=result["n_trades"],
        win_rate=result["win_rate"],
        avg_win=result["avg_win"],
        avg_loss=result["avg_loss"],
        profit_factor=(
            result["profit_factor"] if np.isfinite(result["profit_factor"]) else 999.0
        ),
        expectancy=result["expectancy"],
        total_return=result["total_return"],
        cagr=result["cagr"],
        n_years=result["n_years"],
        max_drawdown=result["max_drawdown"],
        sharpe_per_trade=result["sharpe_per_trade"],
        sharpe_annual=result["sharpe_annual"],
        empirical_kelly=KellyStats(**result["empirical_kelly"]),
        # The equity curve can be thousands of points; the clients plot a line, so
        # downsample to something a phone can render without dropping frames.
        equity_curve=_downsample(result["equity_curve"], 600),
        win_histogram=_histogram(pnl[pnl > 0]),
        loss_histogram=_histogram(pnl[pnl <= 0]),
        prd_reference=result["prd_reference"],
    )


def _downsample(series, max_points: int) -> List[float]:
    arr = np.asarray(series, dtype=float)
    if arr.size <= max_points:
        return [float(x) for x in arr]
    idx = np.linspace(0, arr.size - 1, max_points).astype(int)
    return [float(x) for x in arr[idx]]


def _run_backtest(payload: BacktestRequest) -> BacktestResponse:
    cfg = BacktestConfig(
        n_events=payload.n_events,
        starting_capital=payload.starting_capital,
        trades_per_year=payload.trades_per_year,
    )
    if payload.events:
        events = pd.DataFrame([e.model_dump() for e in payload.events])
        result = run_backtest(events=events, cfg=cfg)
        source = f"real events · {len(events):,} rows"
    else:
        result = run_backtest(cfg=cfg)
        source = f"synthetic universe · {payload.n_events:,} events"
    return _to_response(result, source)


@router.post("/backtest", response_model=BacktestResponse)
async def backtest(payload: BacktestRequest) -> BacktestResponse:
    """
    Prices an ATM calendar through each earnings event with Black-Scholes to
    *derive* win rate / avg win / avg loss rather than asserting the PRD constants.
    """
    try:
        # NumPy-heavy and CPU-bound — keep it off the event loop.
        return await asyncio.to_thread(_run_backtest, payload)
    except RuntimeError as e:
        raise HTTPException(status_code=422, detail=str(e)) from e


@router.post("/backtest/csv", response_model=BacktestResponse)
async def backtest_csv(
    file: UploadFile = File(...),
    trades_per_year: int = 50,
    starting_capital: float = 100_000.0,
) -> BacktestResponse:
    """Run the identical pricing over a user-supplied earnings-event CSV."""
    raw = await file.read()
    if len(raw) > MAX_CSV_BYTES:
        raise HTTPException(status_code=413, detail="CSV exceeds the 5 MB limit.")

    try:
        reader = csv.DictReader(io.StringIO(raw.decode("utf-8-sig")))
        missing = set(REAL_EVENT_COLS) - set(reader.fieldnames or [])
        if missing:
            raise HTTPException(
                status_code=422,
                detail=f"CSV is missing required columns: {sorted(missing)}. "
                       f"Expected: {REAL_EVENT_COLS}",
            )
        events = [
            RealEvent(**{c: float(row[c]) for c in REAL_EVENT_COLS})
            for row in reader
            if all(row.get(c) not in (None, "") for c in REAL_EVENT_COLS)
        ]
    except HTTPException:
        raise
    except (UnicodeDecodeError, ValueError) as e:
        raise HTTPException(status_code=422, detail=f"Could not parse CSV: {e}") from e

    if not events:
        raise HTTPException(status_code=422, detail="CSV contained no usable rows.")

    return await backtest(
        BacktestRequest(
            events=events,
            trades_per_year=trades_per_year,
            starting_capital=starting_capital,
        )
    )


def _run_monte_carlo(payload: MonteCarloRequest) -> MonteCarloResponse:
    result = VolatilityEngine.run_monte_carlo(
        starting_capital=payload.starting_capital,
        win_rate=payload.win_rate,
        avg_win=payload.avg_win,
        avg_loss=payload.avg_loss,
        sizing_fraction=payload.sizing_fraction,
        n_trades=payload.n_trades,
        n_paths=payload.n_paths,
        seed=payload.seed,
    )
    # A 1000-trade fan is 3 x 1001 floats; thin it for the wire.
    keep = 400
    return MonteCarloResponse(
        trade_index=[int(x) for x in _downsample(result["trade_index"], keep)],
        p5=_downsample(result["p5"], keep),
        p50=_downsample(result["p50"], keep),
        p95=_downsample(result["p95"], keep),
        risk_of_ruin=result["risk_of_ruin"],
        median_final_equity=result["median_final_equity"],
        prob_below_start=result["prob_below_start"],
        n_paths=result["n_paths"],
        n_trades=result["n_trades"],
    )


@router.post("/monte-carlo", response_model=MonteCarloResponse)
async def monte_carlo(payload: MonteCarloRequest) -> MonteCarloResponse:
    """
    PRD §7: n_trades sequential trades across n_paths parallel paths. Returns the
    5th/50th/95th percentile equity curves, Risk of Ruin, and P(finish below start).
    """
    return await asyncio.to_thread(_run_monte_carlo, payload)
