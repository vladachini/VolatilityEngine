"""Strategy endpoints: the signal gate, trade structuring, and sizing."""
from __future__ import annotations

from fastapi import APIRouter, Query

from volatility_engine.demo import DEFAULT_HIST_MOVES, DEMO, demo_iv_history

from ..schemas import (
    EvaluateRequest,
    EvaluateResponse,
    MarketInputs,
    SizingResponse,
    TradePlanRequest,
    TradePlanResponse,
)
from ..services.market import evaluate
from ..services.trade import build_sizing, build_trade_plan

router = APIRouter(prefix="/strategy", tags=["strategy"])


@router.post("/evaluate", response_model=EvaluateResponse)
async def evaluate_ticker(payload: EvaluateRequest) -> EvaluateResponse:
    """PRD §3 signal routing + §6 quant filters. Pure function of the inputs."""
    return evaluate(payload.inputs, payload.thresholds)


@router.post("/trade-plan", response_model=TradePlanResponse)
async def trade_plan(payload: TradePlanRequest) -> TradePlanResponse:
    """Legs, strike tilt, contract counts, exit protocol, and the payoff curve."""
    return build_trade_plan(
        inputs=payload.inputs,
        thresholds=payload.thresholds,
        portfolio_value=payload.portfolio_value,
        debit_override=payload.debit_per_spread,
        payoff_points=payload.payoff_points,
    )


@router.get("/sizing", response_model=SizingResponse)
async def sizing(
    portfolio_value: float = Query(100_000.0, gt=0),
) -> SizingResponse:
    """PRD §5: applied-Kelly suggestion and the hard 6% debit ceiling."""
    return build_sizing(portfolio_value)


@router.get("/demo", response_model=MarketInputs)
async def demo_inputs() -> MarketInputs:
    """The 'Load demo ticker' fixture — a clean Recommend setup."""
    return MarketInputs(
        **DEMO,
        historical_iv_series=demo_iv_history(),
        hist_moves=list(DEFAULT_HIST_MOVES),
    )
