"""
API-contract tests — no network, no database.

These assert that the HTTP layer preserves the engine's behaviour: the same demo
fixture that produces a Recommend in `test_engine.py` must produce a Recommend
through the API, with the same numbers.
"""
from fastapi.testclient import TestClient

from app.main import app
from volatility_engine.demo import DEFAULT_HIST_MOVES, DEMO, demo_iv_history

client = TestClient(app)
API = "/api/v1"


def demo_inputs(**overrides) -> dict:
    return {
        **DEMO,
        "historical_iv_series": demo_iv_history(),
        "hist_moves": list(DEFAULT_HIST_MOVES),
        **overrides,
    }


# ----------------------------------------------------------------------
# Signal routing (PRD §3)
# ----------------------------------------------------------------------
def test_demo_fixture_evaluates_to_recommend():
    r = client.post(f"{API}/strategy/evaluate", json={"inputs": demo_inputs()})
    assert r.status_code == 200
    body = r.json()
    assert body["signal"] == "Recommend"
    assert body["conviction"] == "High"  # EM% > 1.25x historical mean move
    assert all(c["passed"] for c in body["checks"] if c["required"])


def test_contango_is_avoid():
    """Slope <= 0 means no front-week premium: the edge does not exist."""
    r = client.post(
        f"{API}/strategy/evaluate",
        json={"inputs": demo_inputs(iv_near=0.40, iv_45=0.55)},
    )
    body = r.json()
    assert body["signal"] == "Avoid"
    assert body["conviction"] is None
    assert body["metrics"]["term_structure_slope"] < 0


def test_backwardation_with_failed_gate_is_consider():
    r = client.post(
        f"{API}/strategy/evaluate",
        json={"inputs": demo_inputs(volume=100_000)},  # fails liquidity
    )
    body = r.json()
    assert body["signal"] == "Consider"
    failed = [c["label"] for c in body["checks"] if c["required"] and not c["passed"]]
    assert failed == ["Liquidity"]


def test_thresholds_are_honoured():
    """Raising the IV/RV gate above the demo's 1.55 ratio must break Recommend."""
    r = client.post(
        f"{API}/strategy/evaluate",
        json={"inputs": demo_inputs(), "thresholds": {"iv_rv_threshold": 2.0}},
    )
    assert r.json()["signal"] == "Consider"


def test_demo_endpoint_round_trips_to_recommend():
    inputs = client.get(f"{API}/strategy/demo").json()
    assert client.post(f"{API}/strategy/evaluate", json={"inputs": inputs}).json()[
        "signal"
    ] == "Recommend"


# ----------------------------------------------------------------------
# Trade structuring + sizing (PRD §4, §5, §6.4, §6.5)
# ----------------------------------------------------------------------
def test_trade_plan_structures_a_calendar_for_recommend():
    r = client.post(
        f"{API}/strategy/trade-plan",
        json={"inputs": demo_inputs(), "portfolio_value": 100_000},
    )
    assert r.status_code == 200
    body = r.json()
    assert body["signal"] == "Recommend"
    legs = body["spread"]["legs"]
    assert [leg["action"] for leg in legs] == ["SELL", "BUY"]
    assert legs[0]["strike"] == legs[1]["strike"]  # same strike = calendar
    assert body["payoff"], "payoff curve should be populated"


def test_upward_drift_tilts_the_strike_above_spot():
    """PRD §6.4: drift beyond the threshold shifts the strike by 0.5 x EM."""
    body = client.post(
        f"{API}/strategy/trade-plan",
        json={"inputs": demo_inputs(drift=0.05), "portfolio_value": 100_000},
    ).json()
    assert body["spread"]["tilt"] == "up"
    assert body["spread"]["strike"] > DEMO["spot"]


def test_no_legs_generated_for_avoid():
    body = client.post(
        f"{API}/strategy/trade-plan",
        json={"inputs": demo_inputs(iv_near=0.40), "portfolio_value": 100_000},
    ).json()
    assert body["signal"] == "Avoid"
    assert body["spread"] is None
    assert body["exits"] is None
    assert body["payoff"] == []
    assert "RECOMMEND" in body["note"]


def test_sizing_respects_the_six_percent_cap():
    body = client.get(f"{API}/strategy/sizing", params={"portfolio_value": 100_000}).json()
    assert body["max_debit_allocation"] == 6_000.0
    # Applied Kelly is the suggestion and must sit under the hard ceiling.
    assert 0 < body["suggested_debit_allocation"] < body["max_debit_allocation"]
    assert round(body["fractional_kelly"], 4) == 0.0324


def test_contract_counts_never_breach_either_dollar_bound():
    body = client.post(
        f"{API}/strategy/trade-plan",
        json={
            "inputs": demo_inputs(),
            "portfolio_value": 100_000,
            "debit_per_spread": 2.50,
        },
    ).json()
    pos = body["position"]
    assert pos["estimated_cost_suggested"] <= pos["suggested_debit_allocation"]
    assert pos["estimated_cost_max"] <= pos["max_debit_allocation"]
    assert pos["contracts_suggested"] <= pos["contracts_max"]


def test_exit_plan_quantifies_the_velocity_level():
    body = client.post(
        f"{API}/strategy/trade-plan",
        json={
            "inputs": demo_inputs(),
            "portfolio_value": 100_000,
            "debit_per_spread": 2.00,
        },
    ).json()
    exits = body["exits"]
    assert exits["take_profit_low_value"] == 2.00 * 1.25
    assert exits["take_profit_high_value"] == 2.00 * 1.35
    assert exits["max_loss"] == 2.00
    # 80% of the crush from 0.85 toward 0.55 -> 0.85 - 0.8*0.30 = 0.61
    assert round(exits["velocity_iv_level"], 4) == 0.61


# ----------------------------------------------------------------------
# Validation (PRD §5, §7)
# ----------------------------------------------------------------------
def test_backtest_derives_stats_and_an_equity_curve():
    body = client.post(
        f"{API}/validation/backtest", json={"n_events": 400, "trades_per_year": 50}
    ).json()
    assert body["n_trades"] > 0
    assert 0.0 < body["win_rate"] < 1.0
    assert body["avg_win"] > 0 and body["avg_loss"] > 0
    assert len(body["equity_curve"]) > 1
    assert body["win_histogram"] and body["loss_histogram"]
    assert body["prd_reference"]["win_rate"] == 0.62


def test_backtest_accepts_real_events():
    events = [
        {"iv_near": 0.80, "iv_far": 0.60, "iv_near_post": 0.58,
         "iv_far_post": 0.57, "realized_move": 0.01},
        {"iv_near": 0.90, "iv_far": 0.62, "iv_near_post": 0.61,
         "iv_far_post": 0.60, "realized_move": -0.12},
    ]
    body = client.post(f"{API}/validation/backtest", json={"events": events}).json()
    assert body["n_trades"] <= len(events)
    assert "real events" in body["source"]


def test_monte_carlo_returns_a_fan_and_risk_of_ruin():
    body = client.post(
        f"{API}/validation/monte-carlo",
        json={"starting_capital": 100_000, "n_trades": 100, "n_paths": 200},
    ).json()
    assert len(body["p5"]) == len(body["p50"]) == len(body["p95"])
    assert 0.0 <= body["risk_of_ruin"] <= 1.0
    assert 0.0 <= body["prob_below_start"] <= 1.0
    # strict=True matters here: without it, zip would silently truncate to the
    # shortest array and this assertion would pass even if the API returned
    # mismatched percentile curves — exactly the bug it exists to catch.
    assert all(
        a <= b <= c
        for a, b, c in zip(body["p5"], body["p50"], body["p95"], strict=True)
    )


def test_monte_carlo_rejects_out_of_range_sizing():
    r = client.post(
        f"{API}/validation/monte-carlo",
        json={"starting_capital": 100_000, "sizing_fraction": 1.5},
    )
    assert r.status_code == 422


def test_backtest_csv_rejects_missing_columns():
    csv_bytes = b"iv_near,iv_far\n0.8,0.6\n"
    r = client.post(
        f"{API}/validation/backtest/csv",
        files={"file": ("events.csv", csv_bytes, "text/csv")},
    )
    assert r.status_code == 422
    assert "missing required columns" in r.json()["detail"].lower()


def test_backtest_csv_runs_on_valid_upload():
    csv_bytes = (
        b"iv_near,iv_far,iv_near_post,iv_far_post,realized_move\n"
        b"0.80,0.60,0.58,0.57,0.01\n"
        b"0.95,0.65,0.63,0.62,-0.03\n"
        b"0.88,0.62,0.60,0.61,0.02\n"
    )
    r = client.post(
        f"{API}/validation/backtest/csv",
        files={"file": ("events.csv", csv_bytes, "text/csv")},
    )
    assert r.status_code == 200
    assert r.json()["n_trades"] > 0


# ----------------------------------------------------------------------
# Meta
# ----------------------------------------------------------------------
def test_health_reports_dependency_state():
    body = client.get(f"{API}/health").json()
    assert body["status"] == "ok"
    assert "database" in body and "ibkr" in body


def test_providers_endpoint_documents_limitations():
    body = client.get(f"{API}/market/providers").json()
    assert body["yahoo"]["available"] is True
    assert body["yahoo"]["realtime"] is False
    assert body["demo"]["available"] is True


def test_demo_provider_quote_needs_no_network():
    body = client.get(f"{API}/market/quote/DEMO", params={"provider": "demo"}).json()
    assert body["inputs"]["ticker"] == "DEMO"
    assert body["meta"]["source"] == "demo fixture"
