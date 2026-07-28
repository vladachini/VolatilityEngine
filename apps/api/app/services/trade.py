"""
Trade structuring service — PRD §4 (legs), §5 (sizing), §6.4 (strike tilt),
§6.5 (exits), plus the payoff curve.

The payoff curve is computed here rather than on the clients so both the web and
mobile apps plot identical numbers from the same Black-Scholes implementation.
"""
from __future__ import annotations

from typing import List, Optional

import numpy as np

from volatility_engine import (
    T_FAR_DAYS,
    T_NEAR_DAYS,
    VolatilityEngine,
    bs_call,
)

from ..schemas import (
    CalendarSpread,
    ExitPlan,
    MarketInputs,
    PayoffPoint,
    PositionPlan,
    SizingResponse,
    Thresholds,
    TradePlanResponse,
)
from .market import evaluate

CONTRACT_MULTIPLIER = 100


def payoff_curve(
    spot: float,
    strike: float,
    iv_near: float,
    iv_45: float,
    debit_per_spread: float,
    n_points: int = 121,
) -> List[PayoffPoint]:
    """
    P&L per spread at front-leg expiry, across a ±18% band around spot.

    At front expiry the short leg is worth its intrinsic value and the back leg
    still carries (T_FAR - T_NEAR) days of extrinsic value at iv_45 — the tent
    shape that makes a calendar profitable near the strike.
    """
    if spot <= 0 or strike <= 0:
        return []
    underlyings = np.linspace(spot * 0.82, spot * 1.18, n_points)
    t_back_left = (T_FAR_DAYS - T_NEAR_DAYS) / 365.0
    values = np.array(
        [bs_call(s, strike, t_back_left, iv_45) - bs_call(s, strike, 0.0, iv_near)
         for s in underlyings]
    )
    pnl = (values - debit_per_spread) * CONTRACT_MULTIPLIER
    return [
        PayoffPoint(underlying=float(s), pnl=float(p))
        for s, p in zip(underlyings, pnl)
    ]


def build_sizing(portfolio_value: float) -> SizingResponse:
    kelly = VolatilityEngine.calculate_kelly_fraction()
    return SizingResponse(
        max_debit_allocation=VolatilityEngine.calculate_position_sizing(portfolio_value),
        suggested_debit_allocation=portfolio_value * kelly["fractional_kelly"],
        full_kelly=kelly["full_kelly"],
        fractional_kelly=kelly["fractional_kelly"],
        win_loss_ratio_b=kelly["win_loss_ratio_b"],
    )


def build_trade_plan(
    inputs: MarketInputs,
    thresholds: Thresholds,
    portfolio_value: float,
    debit_override: Optional[float] = None,
    payoff_points: int = 121,
) -> TradePlanResponse:
    """
    Full trade block for a set of inputs.

    Legs, exits and the payoff curve are only produced for a Recommend signal —
    the PRD is explicit that structuring happens after the gate passes. Sizing is
    always returned, because the 6% ceiling is information the user needs
    regardless of whether this particular setup qualifies.
    """
    result = evaluate(inputs, thresholds)

    if result.signal != "Recommend":
        return TradePlanResponse(
            signal=result.signal,
            spread=None,
            estimated_debit=0.0,
            debit_per_spread=0.0,
            position=PositionPlan(
                **VolatilityEngine.build_position_plan(portfolio_value, 0.0)
            ),
            exits=None,
            payoff=[],
            note=(
                f"Trade legs are only generated for RECOMMEND signals "
                f"(current: {result.signal.upper()}). {result.reason}"
            ),
        )

    spread_raw = VolatilityEngine.build_calendar_spread(
        ticker=inputs.ticker,
        spot_price=inputs.spot,
        expected_move=result.metrics.expected_move_dollars,
        historical_drift=inputs.drift,
        drift_threshold=thresholds.drift_threshold,
    )
    spread = CalendarSpread.model_validate(spread_raw)

    estimated_debit = VolatilityEngine.estimate_calendar_debit(
        inputs.spot, spread.strike, inputs.iv_near, inputs.iv_45
    )
    debit = debit_override if debit_override is not None else round(estimated_debit, 2)

    position = PositionPlan(
        **VolatilityEngine.build_position_plan(portfolio_value, debit)
    )
    exits = ExitPlan(
        **VolatilityEngine.build_exit_plan(debit, inputs.iv_near, inputs.iv_45)
    )

    note = None
    if position.contracts_max == 0:
        note = (
            "Debit too large (or zero) for this portfolio under the 6% cap — "
            "the position sizes below one contract."
        )

    return TradePlanResponse(
        signal=result.signal,
        spread=spread,
        estimated_debit=float(estimated_debit),
        debit_per_spread=float(debit),
        position=position,
        exits=exits,
        payoff=payoff_curve(
            inputs.spot, spread.strike, inputs.iv_near, inputs.iv_45, debit, payoff_points
        ),
        note=note,
    )
