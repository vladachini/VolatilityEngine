"""
Request dependencies: authentication and the current user record.

Auth is Clerk-issued JWTs verified against Clerk's JWKS. The API is a pure
resource server — it never handles credentials, which is what lets the same token
work from both the Next.js app and the Expo app.

When `auth_required` is false (the default for local dev) requests fall back to a
single local user so every endpoint stays exercisable without a Clerk project.
"""
from __future__ import annotations

import logging
import time
from typing import Any, Dict, Optional

import httpx
from fastapi import Depends, Header, HTTPException, status
from jose import jwt
from jose.exceptions import JWTError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import Settings, get_settings
from .db import User, get_session

log = logging.getLogger(__name__)

LOCAL_DEV_SUBJECT = "local-dev-user"

_jwks_cache: Dict[str, Any] = {"keys": None, "fetched_at": 0.0}
_JWKS_TTL = 3600.0


async def _get_jwks(settings: Settings) -> Dict[str, Any]:
    now = time.time()
    if _jwks_cache["keys"] and now - _jwks_cache["fetched_at"] < _JWKS_TTL:
        return _jwks_cache["keys"]
    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.get(settings.clerk_jwks_url)
        resp.raise_for_status()
        keys = resp.json()
    _jwks_cache["keys"] = keys
    _jwks_cache["fetched_at"] = now
    return keys


async def get_subject(
    authorization: Optional[str] = Header(None),
    settings: Settings = Depends(get_settings),
) -> str:
    """Verified Clerk subject (user id), or the local dev subject in open mode."""
    if not settings.auth_required:
        return LOCAL_DEV_SUBJECT

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing bearer token.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    token = authorization.split(" ", 1)[1].strip()

    try:
        jwks = await _get_jwks(settings)
        header = jwt.get_unverified_header(token)
        key = next((k for k in jwks.get("keys", []) if k.get("kid") == header.get("kid")), None)
        if key is None:
            raise HTTPException(status_code=401, detail="Unknown signing key.")
        claims = jwt.decode(
            token,
            key,
            algorithms=[key.get("alg", "RS256")],
            issuer=settings.clerk_issuer or None,
            options={"verify_aud": False},
        )
    except HTTPException:
        raise
    except JWTError as e:
        raise HTTPException(status_code=401, detail=f"Invalid token: {e}") from e
    except Exception as e:  # JWKS fetch failures etc.
        log.exception("Token verification failed")
        raise HTTPException(status_code=503, detail="Auth backend unavailable.") from e

    subject = claims.get("sub")
    if not subject:
        raise HTTPException(status_code=401, detail="Token has no subject.")
    return subject


async def get_current_user(
    subject: str = Depends(get_subject),
    session: AsyncSession = Depends(get_session),
) -> User:
    """Fetch-or-create the local user row for the verified subject."""
    result = await session.execute(select(User).where(User.clerk_user_id == subject))
    user = result.scalar_one_or_none()
    if user is None:
        user = User(clerk_user_id=subject)
        session.add(user)
        await session.flush()
    return user
