"""
Nightly ATM-IV snapshot job.

This is the job that makes PRD §6.1 honest. Yahoo exposes no implied-volatility
history, so `providers/yahoo.py` ranks current IV against a trailing realized-vol
distribution and says so. That approximation is only fixable going forward: IV
history cannot be backfilled, so every night this does not run is a day of the
252-day window permanently lost.

Symbols come from the union of every user's watchlist, so the series accumulates
exactly for the tickers people actually track.
"""
from __future__ import annotations

import asyncio
import logging
from datetime import date

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from ..config import get_settings
from ..db import IVSnapshot, WatchlistEntry, db_available, session_scope
from .market import fetch_quote

log = logging.getLogger(__name__)


async def snapshot_symbols() -> list[str]:
    """Every distinct symbol on any watchlist."""
    async with session_scope() as session:
        rows = (
            await session.execute(select(WatchlistEntry.symbol).distinct())
        ).scalars().all()
    return sorted({s.upper() for s in rows})


async def run_snapshot(symbols: list[str] | None = None) -> dict:
    """Fetch and store one IV reading per symbol for today. Idempotent per day."""
    if not db_available():
        return {"skipped": "no database configured"}

    settings = get_settings()
    symbols = symbols if symbols is not None else await snapshot_symbols()
    if not symbols:
        return {"stored": 0, "errors": [], "note": "no watchlisted symbols"}

    today = date.today()
    provider = "ibkr" if settings.ibkr_enabled else "yahoo"
    stored, errors = 0, []

    for symbol in symbols:
        try:
            # force=True: a cached quote from earlier today would write a stale
            # reading, and the point of the series is one honest close-of-day mark.
            quote = await fetch_quote(symbol, provider=provider, force=True)
            inputs = quote.inputs
            if inputs.iv_30 <= 0:
                errors.append(f"{symbol}: no usable IV")
                continue

            async with session_scope() as session:
                stmt = pg_insert(IVSnapshot).values(
                    symbol=symbol,
                    snapshot_date=today,
                    iv_30=inputs.iv_30,
                    iv_near=inputs.iv_near or None,
                    iv_45=inputs.iv_45 or None,
                    rv_30=inputs.rv_30 or None,
                    source=provider,
                )
                await session.execute(
                    stmt.on_conflict_do_update(
                        index_elements=["symbol", "snapshot_date"],
                        set_={
                            "iv_30": stmt.excluded.iv_30,
                            "iv_near": stmt.excluded.iv_near,
                            "iv_45": stmt.excluded.iv_45,
                            "rv_30": stmt.excluded.rv_30,
                            "source": stmt.excluded.source,
                        },
                    )
                )
            stored += 1
        except Exception as e:
            log.warning("IV snapshot failed for %s: %s", symbol, e)
            errors.append(f"{symbol}: {e}")

        await asyncio.sleep(0.5)  # be polite to the provider

    log.info("IV snapshot complete: %d stored, %d errors", stored, len(errors))
    return {"date": today.isoformat(), "provider": provider, "stored": stored, "errors": errors}
