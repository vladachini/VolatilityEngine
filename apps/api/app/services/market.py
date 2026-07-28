"""
Market-data service: provider dispatch, shared caching, and the engine adapter.

Replaces Streamlit's per-process `@st.cache_data` with a cache that is shared
across every client. Yahoo rate-limits by IP, so one server fetch serving N users
is not just an optimization — it is what makes the scanner usable at all.

Cache tiers:
  1. in-process dict  — sub-millisecond, survives within one worker
  2. quote_cache table — shared across workers/instances, survives restarts
Both honour `quote_cache_ttl_seconds` (default 600s, matching the original app).
"""
from __future__ import annotations

import asyncio
import logging
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

import pandas as pd
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from volatility_engine import VolatilityEngine
from volatility_engine.demo import DEFAULT_HIST_MOVES, DEMO, demo_iv_history

from ..config import get_settings
from ..db import IVSnapshot, QuoteCache
from ..schemas import (
    EvaluateResponse,
    MarketInputs,
    QuoteMeta,
    QuoteResponse,
    ScanRow,
    Thresholds,
)

log = logging.getLogger(__name__)

_memory_cache: Dict[Tuple[str, str], Tuple[float, Dict[str, Any]]] = {}
# Yahoo is unhappy with bursts; cap concurrent scanner fetches.
_yahoo_semaphore = asyncio.Semaphore(4)


# ======================================================================
# Provider dispatch
# ======================================================================
def _demo_payload() -> Dict[str, Any]:
    return {
        **DEMO,
        "historical_iv_series": demo_iv_history(),
        "hist_moves": list(DEFAULT_HIST_MOVES),
        "_meta": {"source": "demo fixture", "next_earnings": None},
    }


async def _fetch_yahoo(symbol: str) -> Dict[str, Any]:
    from volatility_engine.providers.yahoo import fetch_yf_metrics

    async with _yahoo_semaphore:
        # yfinance is synchronous and network-bound; keep it off the event loop.
        return await asyncio.to_thread(fetch_yf_metrics, symbol)


async def _fetch_ibkr(symbol: str) -> Dict[str, Any]:
    from volatility_engine.providers.ibkr import IBKRDataProvider

    from .ibkr_pool import get_connection

    provider = IBKRDataProvider(await get_connection())
    data = await provider.fetch_ticker_metrics(symbol)

    # IBKR gives the true IV series but no earnings calendar without a fundamentals
    # subscription. Yahoo's calendar is free and accurate, so overlay it — best of
    # both rather than falling back to the largest-daily-move proxy.
    try:
        yahoo = await _fetch_yahoo(symbol)
        data["hist_moves"] = yahoo["hist_moves"] or data["hist_moves"]
        data["drift"] = yahoo["drift"] or data["drift"]
        data["_meta"]["next_earnings"] = (yahoo.get("_meta") or {}).get("next_earnings")
    except Exception as e:  # the IBKR data is still fully usable without this
        log.info("Earnings-calendar overlay for %s failed: %s", symbol, e)
    return data


_PROVIDERS = {"yahoo": _fetch_yahoo, "ibkr": _fetch_ibkr}


# ======================================================================
# Cached fetch
# ======================================================================
async def fetch_quote(
    symbol: str,
    provider: str = "yahoo",
    session: Optional[AsyncSession] = None,
    force: bool = False,
) -> QuoteResponse:
    """Fetch engine-ready inputs for one symbol, honouring the shared cache."""
    symbol = symbol.strip().upper()
    settings = get_settings()
    ttl = settings.quote_cache_ttl_seconds

    if provider == "demo":
        return _to_quote_response(_demo_payload(), cached=False)

    if provider not in _PROVIDERS:
        raise ValueError(f"Unknown provider '{provider}'.")

    key = (symbol, provider)
    now = time.time()

    if not force:
        hit = _memory_cache.get(key)
        if hit and now - hit[0] < ttl:
            return _to_quote_response(hit[1], cached=True)

        if session is not None:
            cutoff = datetime.now(timezone.utc) - timedelta(seconds=ttl)
            row = (
                await session.execute(
                    select(QuoteCache).where(
                        QuoteCache.symbol == symbol,
                        QuoteCache.provider == provider,
                        QuoteCache.fetched_at >= cutoff,
                    )
                )
            ).scalar_one_or_none()
            if row is not None:
                _memory_cache[key] = (now, row.payload)
                return _to_quote_response(row.payload, cached=True)

    payload = await _PROVIDERS[provider](symbol)
    _memory_cache[key] = (now, payload)

    if session is not None:
        try:
            stmt = pg_insert(QuoteCache).values(
                symbol=symbol, provider=provider, payload=payload,
                fetched_at=datetime.now(timezone.utc),
            )
            await session.execute(
                stmt.on_conflict_do_update(
                    index_elements=["symbol", "provider"],
                    set_={"payload": stmt.excluded.payload,
                          "fetched_at": stmt.excluded.fetched_at},
                )
            )
        except Exception as e:  # caching must never fail the request
            log.warning("Quote cache write failed for %s/%s: %s", symbol, provider, e)

    return _to_quote_response(payload, cached=False)


def _to_quote_response(payload: Dict[str, Any], cached: bool) -> QuoteResponse:
    meta = dict(payload.get("_meta") or {})
    meta["cached"] = cached
    meta.setdefault("source", "unknown")
    return QuoteResponse(
        inputs=MarketInputs(
            ticker=payload.get("ticker", "—"),
            spot=float(payload.get("spot", 0.0)),
            iv_near=float(payload.get("iv_near", 0.0)),
            iv_45=float(payload.get("iv_45", 0.0)),
            iv_30=float(payload.get("iv_30", 0.0)),
            rv_30=float(payload.get("rv_30", 0.0)),
            volume=int(payload.get("volume", 0)),
            atm_call=float(payload.get("atm_call", 0.0)),
            atm_put=float(payload.get("atm_put", 0.0)),
            drift=float(payload.get("drift", 0.0)),
            historical_iv_series=[float(x) for x in payload.get("historical_iv_series", [])],
            hist_moves=[float(x) for x in payload.get("hist_moves", [])],
        ),
        meta=QuoteMeta(**{k: v for k, v in meta.items() if k in QuoteMeta.model_fields}),
    )


# ======================================================================
# Engine adapter
# ======================================================================
def evaluate(inputs: MarketInputs, thresholds: Thresholds) -> EvaluateResponse:
    """Run the PRD §3 + §6 gate over a set of inputs."""
    iv_series = pd.Series(inputs.historical_iv_series or [], dtype=float)
    result = VolatilityEngine.evaluate_ticker(
        iv_near=inputs.iv_near,
        iv_45=inputs.iv_45,
        iv_30=inputs.iv_30,
        rv_30=inputs.rv_30,
        avg_30day_volume=int(inputs.volume),
        historical_iv_series=iv_series,
        atm_call_price=inputs.atm_call,
        atm_put_price=inputs.atm_put,
        historical_moves=list(inputs.hist_moves or []),
        spot_price=float(inputs.spot),
        vol_threshold=int(thresholds.vol_threshold),
        iv_rv_threshold=float(thresholds.iv_rv_threshold),
    )
    return EvaluateResponse.model_validate(result)


async def resolve_iv_series(
    symbol: str, session: Optional[AsyncSession], fallback: List[float]
) -> Tuple[List[float], str]:
    """
    Prefer accumulated real IV snapshots over the provider's proxy series.

    Returns (series, source). Until roughly a year of snapshots exists the proxy
    is still the better-conditioned estimate, so we require a meaningful window
    before switching — a 20-point history would produce a meaningless percentile.
    """
    if session is None:
        return fallback, "proxy"
    try:
        rows = (
            await session.execute(
                select(IVSnapshot.iv_30)
                .where(IVSnapshot.symbol == symbol.upper())
                .order_by(IVSnapshot.snapshot_date.desc())
                .limit(252)
            )
        ).scalars().all()
    except Exception as e:
        log.warning("IV snapshot lookup failed for %s: %s", symbol, e)
        return fallback, "proxy"

    if len(rows) >= 60:
        return [float(x) for x in reversed(rows)], "snapshots"
    return fallback, "proxy"


# ======================================================================
# Scanner
# ======================================================================
async def scan_symbols(
    symbols: List[str],
    thresholds: Thresholds,
    provider: str = "yahoo",
    session: Optional[AsyncSession] = None,
) -> Tuple[List[ScanRow], List[str]]:
    """Evaluate a watchlist and rank by signal -> conviction -> IV percentile."""
    unique = sorted({s.strip().upper() for s in symbols if s.strip()})
    rows: List[ScanRow] = []
    errors: List[str] = []

    async def one(sym: str) -> None:
        try:
            quote = await fetch_quote(sym, provider=provider, session=session)
            result = evaluate(quote.inputs, thresholds)
            m = result.metrics
            rows.append(
                ScanRow(
                    ticker=sym,
                    signal=result.signal,
                    conviction=result.conviction,
                    slope=round(m.term_structure_slope, 4),
                    iv_rv=round(m.iv_rv_ratio, 2),
                    iv_percentile=round(m.iv_percentile, 1),
                    expected_move_pct=round(m.expected_move_pct * 100, 2),
                    adv_millions=round(m.avg_30day_volume / 1e6, 2),
                    next_earnings=quote.meta.next_earnings,
                )
            )
        except Exception as e:
            errors.append(f"{sym}: {e}")

    await asyncio.gather(*(one(s) for s in unique))

    sig_rank = {"Recommend": 0, "Consider": 1, "Avoid": 2}
    conv_rank = {"High": 0, "Standard": 1, None: 2}
    rows.sort(
        key=lambda r: (sig_rank[r.signal], conv_rank.get(r.conviction, 2), -r.iv_percentile)
    )
    return rows, sorted(errors)
