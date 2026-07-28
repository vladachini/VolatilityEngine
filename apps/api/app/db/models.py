"""
SQLAlchemy 2.0 models.

Scope note: the strategy math is stateless — everything in `volatility_engine` is a
pure function of its inputs. The database exists for the things a multi-client app
needs that a single-user Streamlit session did not:

  users        — identity, so a watchlist follows you from web to phone
  watchlist    — replaces the hardcoded scanner text box
  saved_plans  — a trade journal; the Streamlit app forgot everything on refresh
  iv_snapshots — the important one. Yahoo exposes no IV history, so the current
                 IV percentile (PRD §6.1) is computed against a realized-vol proxy.
                 Snapshotting ATM IV nightly builds a real 252-day series over time,
                 which cannot be backfilled after the fact.
  quote_cache  — the old @st.cache_data 10-min cache, shared across all clients so
                 N users cost Yahoo one fetch instead of N.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Any, Dict, Optional

from sqlalchemy import (
    BigInteger,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    # Clerk's subject claim. The API never stores passwords.
    clerk_user_id: Mapped[str] = mapped_column(String(191), unique=True, index=True)
    email: Mapped[Optional[str]] = mapped_column(String(320), nullable=True)
    portfolio_value: Mapped[float] = mapped_column(Float, default=100_000.0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    watchlist: Mapped[list["WatchlistEntry"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )
    plans: Mapped[list["SavedPlan"]] = relationship(
        back_populates="user", cascade="all, delete-orphan"
    )


class WatchlistEntry(Base):
    __tablename__ = "watchlist_entries"
    __table_args__ = (
        UniqueConstraint("user_id", "symbol", name="uq_watchlist_user_symbol"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    symbol: Mapped[str] = mapped_column(String(12), index=True)
    note: Mapped[Optional[str]] = mapped_column(String(280), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    user: Mapped[User] = relationship(back_populates="watchlist")


class SavedPlan(Base):
    """A trade plan the user chose to keep — the journal behind win/loss review."""

    __tablename__ = "saved_plans"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    ticker: Mapped[str] = mapped_column(String(12), index=True)
    signal: Mapped[str] = mapped_column(String(16))
    conviction: Mapped[Optional[str]] = mapped_column(String(16), nullable=True)
    strike: Mapped[float] = mapped_column(Float)
    debit_per_spread: Mapped[float] = mapped_column(Float)
    contracts: Mapped[int] = mapped_column(Integer)
    portfolio_value: Mapped[float] = mapped_column(Float)
    # Full inputs + metrics at save time, so a plan stays interpretable after the
    # market has moved on.
    snapshot: Mapped[Dict[str, Any]] = mapped_column(JSONB, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    user: Mapped[User] = relationship(back_populates="plans")


class IVSnapshot(Base):
    """
    One ATM implied-vol reading per symbol per day.

    Written by the nightly job. After ~1 year of accumulation the IV percentile in
    PRD §6.1 can be computed against genuine IV history instead of the documented
    realized-vol proxy the Yahoo provider is forced to use.
    """

    __tablename__ = "iv_snapshots"
    __table_args__ = (
        UniqueConstraint("symbol", "snapshot_date", name="uq_iv_symbol_date"),
        Index("ix_iv_symbol_date_desc", "symbol", "snapshot_date"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(12), index=True)
    snapshot_date: Mapped[date] = mapped_column(Date)
    iv_30: Mapped[float] = mapped_column(Float)
    iv_near: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    iv_45: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    rv_30: Mapped[Optional[float]] = mapped_column(Float, nullable=True)
    source: Mapped[str] = mapped_column(String(16), default="yahoo")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class QuoteCache(Base):
    """Shared provider-fetch cache. Keyed by (symbol, provider), TTL-checked on read."""

    __tablename__ = "quote_cache"
    __table_args__ = (
        UniqueConstraint("symbol", "provider", name="uq_quote_symbol_provider"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    symbol: Mapped[str] = mapped_column(String(12), index=True)
    provider: Mapped[str] = mapped_column(String(16))
    payload: Mapped[Dict[str, Any]] = mapped_column(JSONB)
    fetched_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), index=True
    )
