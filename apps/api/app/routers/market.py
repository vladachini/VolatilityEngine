"""Market-data endpoints: provider quotes, watchlist scanning, IV history."""
from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import IVSnapshot, db_available, get_session
from ..schemas import (
    IVHistoryResponse,
    IVSnapshotPoint,
    ProviderName,
    QuoteResponse,
    ScanRequest,
    ScanResponse,
)
from ..services.ibkr_pool import connection_status
from ..services.market import fetch_quote, scan_symbols

router = APIRouter(prefix="/market", tags=["market"])


async def _optional_session() -> Optional[AsyncSession]:
    """Yield a session when a database is configured, else None.

    Market endpoints work without persistence — the DB only adds shared caching
    and real IV history — so they must not 500 when DATABASE_URL is unset.
    """
    if not db_available():
        yield None
        return
    async for session in get_session():
        yield session


@router.get("/quote/{symbol}", response_model=QuoteResponse)
async def quote(
    symbol: str,
    provider: ProviderName = Query("yahoo"),
    force: bool = Query(False, description="Bypass the cache and refetch."),
    session: Optional[AsyncSession] = Depends(_optional_session),
) -> QuoteResponse:
    """Engine-ready inputs for one symbol, from Yahoo, IBKR, or the demo fixture."""
    try:
        return await fetch_quote(symbol, provider=provider, session=session, force=force)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"{symbol}: {e}") from e


@router.post("/scan", response_model=ScanResponse)
async def scan(
    payload: ScanRequest,
    session: Optional[AsyncSession] = Depends(_optional_session),
) -> ScanResponse:
    """Scan a watchlist and rank by signal -> conviction -> IV percentile."""
    rows, errors = await scan_symbols(
        payload.symbols, payload.thresholds, provider=payload.provider, session=session
    )
    return ScanResponse(rows=rows, errors=errors)


@router.get("/iv-history/{symbol}", response_model=IVHistoryResponse)
async def iv_history(
    symbol: str,
    session: Optional[AsyncSession] = Depends(_optional_session),
) -> IVHistoryResponse:
    """
    Accumulated nightly IV snapshots for a symbol.

    Empty until the snapshot job has been running — see `services/snapshots.py`.
    Until then the IV percentile falls back to the provider's proxy series.
    """
    if session is None:
        return IVHistoryResponse(
            symbol=symbol.upper(),
            points=[],
            source="proxy",
            note="No database configured — IV percentile uses the provider proxy series.",
        )

    rows = (
        await session.execute(
            select(IVSnapshot)
            .where(IVSnapshot.symbol == symbol.upper())
            .order_by(IVSnapshot.snapshot_date.desc())
            .limit(252)
        )
    ).scalars().all()

    points = [
        IVSnapshotPoint(
            date=r.snapshot_date.isoformat(),
            iv_30=r.iv_30,
            iv_near=r.iv_near,
            iv_45=r.iv_45,
            rv_30=r.rv_30,
        )
        for r in reversed(rows)
    ]
    enough = len(points) >= 60
    return IVHistoryResponse(
        symbol=symbol.upper(),
        points=points,
        source="snapshots" if enough else "proxy",
        note=(
            f"{len(points)} real IV snapshots — driving the 252-day percentile."
            if enough
            else f"{len(points)} snapshots collected; need 60+ before the percentile "
                 f"switches off the realized-vol proxy."
        ),
    )


@router.get("/providers")
async def providers() -> dict:
    """Which data sources this deployment can serve, and their honest limitations."""
    ibkr = connection_status()
    return {
        "yahoo": {
            "available": True,
            "realtime": False,
            "notes": (
                "Free, keyless, ~15-min delayed. No IV history — the percentile uses a "
                "trailing 30-day realized-vol proxy. Not suitable for the §6.5 velocity exit."
            ),
        },
        "ibkr": {
            "available": ibkr["enabled"],
            "connected": ibkr["connected"],
            "realtime": ibkr["realtime"],
            "notes": (
                "True IV history and OPRA-quality quotes. Requires IB Gateway/TWS "
                "reachable from the API host and, for real-time greeks, an OPRA "
                "market-data subscription."
            ),
        },
        "demo": {"available": True, "realtime": False, "notes": "Static Recommend fixture."},
    }
