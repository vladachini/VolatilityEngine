"""
Volatility Engine API — FastAPI service backing the Next.js web app and the Expo
mobile app.

The strategy math lives in the `volatility_engine` package and is untouched by
this layer: same engine, same backtest, same Monte Carlo the Streamlit app used,
now served over HTTP so two clients can share one implementation.

Run:  uvicorn app.main:app --reload
Docs: http://localhost:8000/docs
"""
from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from apscheduler.triggers.cron import CronTrigger
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .db import db_available, dispose_engine, init_engine
from .routers import health, market, strategy, validation, watchlist
from .services.ibkr_pool import close_connection
from .services.snapshots import run_snapshot

logging.basicConfig(level=logging.INFO)
log = logging.getLogger(__name__)

settings = get_settings()
scheduler: AsyncIOScheduler | None = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global scheduler
    init_engine()

    if settings.iv_snapshot_enabled and db_available():
        scheduler = AsyncIOScheduler(timezone="UTC")
        scheduler.add_job(
            run_snapshot,
            CronTrigger(hour=settings.iv_snapshot_cron_hour, minute=0),
            id="iv_snapshot",
            max_instances=1,
            coalesce=True,  # a missed run should fire once, not queue up
        )
        scheduler.start()
        log.info("IV snapshot job scheduled for %02d:00 UTC", settings.iv_snapshot_cron_hour)

    yield

    if scheduler is not None:
        scheduler.shutdown(wait=False)
    await close_connection()
    await dispose_engine()


app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    description=(
        "Earnings IV-crush Long Calendar Spread engine (PRD v3.1). Deterministic "
        "signal routing, 10% fractional Kelly sizing under a hard 6% debit cap, "
        "Black-Scholes backtest, and Monte Carlo validation."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

API_PREFIX = "/api/v1"
app.include_router(health.router, prefix=API_PREFIX)
app.include_router(strategy.router, prefix=API_PREFIX)
app.include_router(market.router, prefix=API_PREFIX)
app.include_router(validation.router, prefix=API_PREFIX)
app.include_router(watchlist.router, prefix=API_PREFIX)


@app.get("/")
async def root() -> dict:
    return {
        "name": settings.app_name,
        "docs": "/docs",
        "api": API_PREFIX,
        "disclaimer": "Educational tool — not investment advice.",
    }
