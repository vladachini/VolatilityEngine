"""
User-scoped persistence: the watchlist and the saved-plan journal.

These are the endpoints that need a database and an identity. Everything under
/strategy and /validation stays anonymous and stateless.
"""
from __future__ import annotations

from typing import List

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from ..db import SavedPlan as SavedPlanModel
from ..db import User, WatchlistEntry, get_session
from ..deps import get_current_user
from ..schemas import SavedPlan, SavedPlanCreate, WatchlistCreate, WatchlistItem

router = APIRouter(tags=["user"])


# ======================================================================
# Watchlist — replaces the scanner's hardcoded ticker box
# ======================================================================
@router.get("/watchlist", response_model=List[WatchlistItem])
async def list_watchlist(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> List[WatchlistItem]:
    rows = (
        await session.execute(
            select(WatchlistEntry)
            .where(WatchlistEntry.user_id == user.id)
            .order_by(WatchlistEntry.symbol)
        )
    ).scalars().all()
    return [WatchlistItem(id=r.id, symbol=r.symbol, note=r.note) for r in rows]


@router.post("/watchlist", response_model=WatchlistItem, status_code=status.HTTP_201_CREATED)
async def add_watchlist(
    payload: WatchlistCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> WatchlistItem:
    entry = WatchlistEntry(
        user_id=user.id, symbol=payload.symbol.strip().upper(), note=payload.note
    )
    session.add(entry)
    try:
        await session.flush()
    except IntegrityError as e:
        await session.rollback()
        raise HTTPException(
            status_code=409, detail=f"{payload.symbol.upper()} is already on the watchlist."
        ) from e
    return WatchlistItem(id=entry.id, symbol=entry.symbol, note=entry.note)


@router.delete("/watchlist/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def remove_watchlist(
    entry_id: int,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> None:
    result = await session.execute(
        delete(WatchlistEntry).where(
            WatchlistEntry.id == entry_id, WatchlistEntry.user_id == user.id
        )
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Watchlist entry not found.")


# ======================================================================
# Saved plans — the trade journal
# ======================================================================
@router.get("/plans", response_model=List[SavedPlan])
async def list_plans(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> List[SavedPlan]:
    rows = (
        await session.execute(
            select(SavedPlanModel)
            .where(SavedPlanModel.user_id == user.id)
            .order_by(SavedPlanModel.created_at.desc())
            .limit(200)
        )
    ).scalars().all()
    return [_plan_out(r) for r in rows]


@router.post("/plans", response_model=SavedPlan, status_code=status.HTTP_201_CREATED)
async def save_plan(
    payload: SavedPlanCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> SavedPlan:
    plan = SavedPlanModel(user_id=user.id, **payload.model_dump())
    session.add(plan)
    await session.flush()
    return _plan_out(plan)


@router.delete("/plans/{plan_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_plan(
    plan_id: int,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_session),
) -> None:
    result = await session.execute(
        delete(SavedPlanModel).where(
            SavedPlanModel.id == plan_id, SavedPlanModel.user_id == user.id
        )
    )
    if result.rowcount == 0:
        raise HTTPException(status_code=404, detail="Plan not found.")


def _plan_out(p: SavedPlanModel) -> SavedPlan:
    return SavedPlan(
        id=p.id,
        ticker=p.ticker,
        signal=p.signal,
        conviction=p.conviction,
        strike=p.strike,
        debit_per_spread=p.debit_per_spread,
        contracts=p.contracts,
        portfolio_value=p.portfolio_value,
        snapshot=p.snapshot or {},
        created_at=p.created_at.isoformat() if p.created_at else "",
    )
