"""Security: JWT authentication, Argon2 password hashing, RBAC."""

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Annotated
from uuid import UUID

import jwt
from jwt import InvalidTokenError
from argon2 import PasswordHasher
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select

from dhaba.backend.core.config import settings
from dhaba.backend.core.database import DbSession
from dhaba.backend.core.rate_limit import limit_authenticated_request
from dhaba.backend.models.user import User
from dhaba.backend.models.refresh_session import RefreshSession

logger = logging.getLogger(__name__)

hasher = PasswordHasher()

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")


def hash_password(password: str) -> str:
    """Hash a plain password using Argon2 (preserves learning objective)."""
    return hasher.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plain password against an Argon2 hash."""
    try:
        hasher.verify(hashed_password, plain_password)
        return True
    except Exception:
        return False


def create_access_token(data: dict[str, Any], expires_delta: timedelta | None = None) -> str:
    """Create a JWT access token."""
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta if expires_delta is not None else timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire, "type": "access", "iss": settings.JWT_ISSUER, "aud": settings.JWT_AUDIENCE})
    return jwt.encode(to_encode, settings.SECRET_KEY.get_secret_value(), algorithm=settings.ALGORITHM)


def create_refresh_token(data: dict[str, Any], expires_at: datetime | None = None) -> str:
    """Create a JWT refresh token with longer expiry."""
    to_encode = data.copy()
    expire = expires_at or (datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS))
    to_encode.update({"exp": expire, "type": "refresh", "iss": settings.JWT_ISSUER, "aud": settings.JWT_AUDIENCE})
    return jwt.encode(to_encode, settings.SECRET_KEY.get_secret_value(), algorithm=settings.ALGORITHM)


def decode_token(token: str, token_type: str = "access") -> dict[str, Any]:
    """Decode and validate a JWT token."""
    try:
        payload = jwt.decode(
            token, settings.SECRET_KEY.get_secret_value(), algorithms=[settings.ALGORITHM],
            issuer=settings.JWT_ISSUER, audience=settings.JWT_AUDIENCE,
            options={"require": ["exp", "sub", "iss", "aud"]},
        )
        if payload.get("type") != token_type or not payload["sub"]:
            raise InvalidTokenError("Invalid token purpose or subject")
        return payload
    except (InvalidTokenError, ValueError) as exc:
        raise invalid_credentials() from exc


def invalid_credentials() -> HTTPException:
    return HTTPException(status_code=401, detail="Invalid authentication credentials",
                         headers={"WWW-Authenticate": "Bearer"})


def token_identifier(payload: dict[str, Any], claim: str) -> UUID:
    try:
        return UUID(payload[claim])
    except (KeyError, AttributeError, TypeError, ValueError) as exc:
        raise invalid_credentials() from exc


async def get_current_user(
    request: Request,
    db: DbSession,
    token: str = Depends(oauth2_scheme),
) -> User:
    """Get the current authenticated user from JWT token."""
    user = await get_token_user(db, token)
    await limit_authenticated_request(request, str(user.id))
    return user


async def get_token_user(db: DbSession, token: str, token_type: str = "access") -> User:
    """Resolve a valid token to its current account and role."""
    payload = decode_token(token, token_type)
    username = payload["sub"]

    from dhaba.backend.repositories.user import UserRepository

    repo = UserRepository(db)
    user = await repo.get_by_username(username)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User not found",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Inactive user",
        )
    if "sid" in payload:
        session_id = token_identifier(payload, "sid")
        active = await db.scalar(select(RefreshSession.id).where(
            RefreshSession.id == session_id,
            RefreshSession.user_id == user.id,
            RefreshSession.revoked_at.is_(None),
            RefreshSession.expires_at > datetime.now(timezone.utc),
        ))
        if active is None:
            raise invalid_credentials()
    return user


def require_role(*roles: str):
    """Dependency factory that enforces role-based access control."""

    def role_checker(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Insufficient permissions",
            )
        return current_user

    return role_checker


# Pre-built role dependencies
require_customer = require_role("customer")
require_admin = require_role("admin")
require_kitchen_staff = require_role("kitchen_staff")
require_staff = require_role("staff")

# User type for type hints
CurrentUser = Annotated[User, Depends(get_current_user)]
