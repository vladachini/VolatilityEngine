"""Async SQLAlchemy engine/session wiring.

The API degrades gracefully without a database: every strategy endpoint is pure
math and needs no persistence, so a missing DATABASE_URL only disables the
watchlist, journal, IV-history, and shared-cache features. That keeps local dev
and the demo path zero-setup.
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator, Optional

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from ..config import get_settings

log = logging.getLogger(__name__)

_engine: Optional[AsyncEngine] = None
_sessionmaker: Optional[async_sessionmaker[AsyncSession]] = None


def init_engine() -> Optional[AsyncEngine]:
    global _engine, _sessionmaker
    settings = get_settings()
    if not settings.database_url:
        log.warning("DATABASE_URL not set — persistence features are disabled.")
        return None
    if _engine is None:
        _engine = create_async_engine(
            settings.database_url,
            echo=settings.db_echo,
            pool_pre_ping=True,  # Neon scales to zero; stale conns must be detected
            pool_size=5,
            max_overflow=5,
        )
        _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False)
    return _engine


async def dispose_engine() -> None:
    global _engine, _sessionmaker
    if _engine is not None:
        await _engine.dispose()
    _engine = None
    _sessionmaker = None


def db_available() -> bool:
    return _sessionmaker is not None


@asynccontextmanager
async def session_scope() -> AsyncIterator[AsyncSession]:
    """Standalone session context — for background jobs, outside request scope."""
    if _sessionmaker is None:
        raise RuntimeError("Database is not configured (DATABASE_URL missing).")
    async with _sessionmaker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def get_session() -> AsyncIterator[AsyncSession]:
    """FastAPI dependency."""
    if _sessionmaker is None:
        raise RuntimeError("Database is not configured (DATABASE_URL missing).")
    async with _sessionmaker() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise
