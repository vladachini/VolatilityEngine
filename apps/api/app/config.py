"""Runtime configuration, read from the environment (12-factor)."""
from __future__ import annotations

from functools import lru_cache
from typing import Annotated, List

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # --- App ---
    app_name: str = "Volatility Engine API"
    environment: str = "development"
    debug: bool = False

    # --- CORS: the web app and Expo dev client origins ---
    # Browsers treat "localhost" and "127.0.0.1" as different origins, so both
    # spellings of every dev port must be listed or the first request a developer
    # makes fails a preflight for no obvious reason.
    #
    # NoDecode is required, not decorative: pydantic-settings tries to JSON-parse
    # any complex-typed env var BEFORE field validators run, so a plain
    # `List[str]` would reject the documented comma-separated form
    # (CORS_ORIGINS=http://a,http://b) with a SettingsError at import time — the
    # app would not start at all. NoDecode hands the raw string to the validator
    # below instead.
    cors_origins: Annotated[List[str], NoDecode] = Field(
        default_factory=lambda: [
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:8081",  # Expo dev server / Metro
            "http://127.0.0.1:8081",
            "http://localhost:19006",  # Expo web
            "http://127.0.0.1:19006",
        ]
    )

    # --- Database (Neon Postgres) ---
    # asyncpg driver: postgresql+asyncpg://user:pass@host/db
    database_url: str = "postgresql+asyncpg://postgres:postgres@localhost:5432/volatility"
    db_echo: bool = False

    # --- Auth (Clerk) ---
    # When unset, the API runs in open mode — fine for local dev, never in prod.
    clerk_jwks_url: str = ""
    clerk_issuer: str = ""
    auth_required: bool = False

    # --- Market data ---
    quote_cache_ttl_seconds: int = 600  # mirrors the old @st.cache_data 10-min cache
    default_provider: str = "yahoo"

    # --- IBKR ---
    ibkr_host: str = "127.0.0.1"
    ibkr_port: int = 7497  # TWS paper. Gateway paper = 4002, live = 4001
    ibkr_client_id: int = 17
    ibkr_market_data_type: int = 3  # 1=live (needs OPRA), 3=delayed
    ibkr_enabled: bool = False

    # --- Scheduled jobs ---
    # Nightly ATM-IV snapshot. This is what eventually replaces the Yahoo
    # realized-vol proxy with a true 252-day IV percentile series.
    iv_snapshot_enabled: bool = False
    iv_snapshot_cron_hour: int = 22  # UTC, after the US close

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _split_origins(cls, v):
        """Accept both a comma-separated string (env) and a real list (code)."""
        if isinstance(v, str):
            return [o.strip() for o in v.split(",") if o.strip()]
        return v


@lru_cache
def get_settings() -> Settings:
    return Settings()
