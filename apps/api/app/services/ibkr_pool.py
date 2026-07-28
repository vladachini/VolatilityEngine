"""
Process-wide IB Gateway connection.

IBKR allows a limited number of concurrent API clients per session and a
connect/disconnect cycle costs seconds, so the API holds one connection for the
life of the process rather than opening one per request. `IBKRConnection.ensure()`
handles the reconnect after IB Gateway's forced daily restart.
"""
from __future__ import annotations

from typing import Optional

from volatility_engine.providers.ibkr import IBKRConnection

from ..config import get_settings

_connection: Optional[IBKRConnection] = None


async def get_connection() -> IBKRConnection:
    global _connection
    settings = get_settings()
    if not settings.ibkr_enabled:
        raise RuntimeError(
            "IBKR is disabled. Set IBKR_ENABLED=true and make sure TWS or IB Gateway "
            "is reachable at the configured host/port."
        )
    if _connection is None:
        _connection = IBKRConnection(
            host=settings.ibkr_host,
            port=settings.ibkr_port,
            client_id=settings.ibkr_client_id,
            market_data_type=settings.ibkr_market_data_type,
        )
    await _connection.ensure()
    return _connection


async def close_connection() -> None:
    global _connection
    if _connection is not None:
        await _connection.close()
    _connection = None


def connection_status() -> dict:
    settings = get_settings()
    return {
        "enabled": settings.ibkr_enabled,
        "connected": _connection is not None and _connection.connected,
        "host": settings.ibkr_host,
        "port": settings.ibkr_port,
        "market_data_type": settings.ibkr_market_data_type,
        "realtime": settings.ibkr_market_data_type == 1,
    }
