"""Initial schema: users, watchlist, saved plans, IV snapshots, quote cache.

Revision ID: 0001
Revises:
Create Date: 2026-07-28
"""
from typing import Sequence, Union

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0001"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("clerk_user_id", sa.String(length=191), nullable=False),
        sa.Column("email", sa.String(length=320), nullable=True),
        sa.Column("portfolio_value", sa.Float(), nullable=False, server_default="100000.0"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_users_clerk_user_id", "users", ["clerk_user_id"], unique=True)

    op.create_table(
        "watchlist_entries",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("symbol", sa.String(length=12), nullable=False),
        sa.Column("note", sa.String(length=280), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "symbol", name="uq_watchlist_user_symbol"),
    )
    op.create_index("ix_watchlist_entries_user_id", "watchlist_entries", ["user_id"])
    op.create_index("ix_watchlist_entries_symbol", "watchlist_entries", ["symbol"])

    op.create_table(
        "saved_plans",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("user_id", sa.BigInteger(), nullable=False),
        sa.Column("ticker", sa.String(length=12), nullable=False),
        sa.Column("signal", sa.String(length=16), nullable=False),
        sa.Column("conviction", sa.String(length=16), nullable=True),
        sa.Column("strike", sa.Float(), nullable=False),
        sa.Column("debit_per_spread", sa.Float(), nullable=False),
        sa.Column("contracts", sa.Integer(), nullable=False),
        sa.Column("portfolio_value", sa.Float(), nullable=False),
        sa.Column(
            "snapshot", postgresql.JSONB(astext_type=sa.Text()), nullable=False,
            server_default=sa.text("'{}'::jsonb"),
        ),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_saved_plans_user_id", "saved_plans", ["user_id"])
    op.create_index("ix_saved_plans_ticker", "saved_plans", ["ticker"])

    # The series that eventually replaces the realized-vol proxy in PRD §6.1.
    op.create_table(
        "iv_snapshots",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("symbol", sa.String(length=12), nullable=False),
        sa.Column("snapshot_date", sa.Date(), nullable=False),
        sa.Column("iv_30", sa.Float(), nullable=False),
        sa.Column("iv_near", sa.Float(), nullable=True),
        sa.Column("iv_45", sa.Float(), nullable=True),
        sa.Column("rv_30", sa.Float(), nullable=True),
        sa.Column("source", sa.String(length=16), nullable=False, server_default="yahoo"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("symbol", "snapshot_date", name="uq_iv_symbol_date"),
    )
    op.create_index("ix_iv_snapshots_symbol", "iv_snapshots", ["symbol"])
    op.create_index("ix_iv_symbol_date_desc", "iv_snapshots", ["symbol", "snapshot_date"])

    op.create_table(
        "quote_cache",
        sa.Column("id", sa.BigInteger(), autoincrement=True, nullable=False),
        sa.Column("symbol", sa.String(length=12), nullable=False),
        sa.Column("provider", sa.String(length=16), nullable=False),
        sa.Column("payload", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column(
            "fetched_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("symbol", "provider", name="uq_quote_symbol_provider"),
    )
    op.create_index("ix_quote_cache_symbol", "quote_cache", ["symbol"])
    op.create_index("ix_quote_cache_fetched_at", "quote_cache", ["fetched_at"])


def downgrade() -> None:
    op.drop_table("quote_cache")
    op.drop_table("iv_snapshots")
    op.drop_table("saved_plans")
    op.drop_table("watchlist_entries")
    op.drop_table("users")
