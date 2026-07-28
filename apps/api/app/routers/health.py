"""Health and capability reporting."""
from __future__ import annotations

from fastapi import APIRouter
from sqlalchemy import text

from ..config import get_settings
from ..db import db_available, session_scope
from ..services.ibkr_pool import connection_status

router = APIRouter(tags=["meta"])


@router.get("/health")
async def health() -> dict:
    """Liveness plus the state of each optional dependency."""
    settings = get_settings()

    database = {"configured": db_available(), "reachable": False}
    if db_available():
        try:
            async with session_scope() as session:
                await session.execute(text("SELECT 1"))
            database["reachable"] = True
        except Exception as e:
            database["error"] = str(e)

    return {
        "status": "ok",
        "environment": settings.environment,
        "database": database,
        "ibkr": connection_status(),
        "auth_required": settings.auth_required,
    }
