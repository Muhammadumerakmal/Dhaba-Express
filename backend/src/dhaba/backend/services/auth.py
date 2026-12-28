"""Authentication service - registration, login, token management."""

from datetime import datetime, timedelta, timezone
from uuid import uuid4

from anyio import to_thread
from fastapi import HTTPException
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from dhaba.backend.core.config import settings
from dhaba.backend.core.security import (
    hash_password,
    verify_password,
    create_access_token,
    create_refresh_token,
    decode_token,
    invalid_credentials,
    token_identifier,
)
from dhaba.backend.repositories.user import UserRepository
from dhaba.backend.models.user import User
from dhaba.backend.models.refresh_session import RefreshSession

_DUMMY_PASSWORD_HASH = hash_password("unused-comparison-password")


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


class AuthService:
    """Authentication business logic service."""

    def __init__(self, db: AsyncSession):
        self.db = db
        self.user_repo = UserRepository(db)

    async def register(self, username: str, email: str, password: str) -> User:
        """Register a new user with Argon2 password hashing."""
        existing = await self.user_repo.get_by_username(username)
        if existing:
            raise ValueError("Username already taken")

        existing_email = await self.user_repo.get_by_email(email)
        if existing_email:
            raise ValueError("Email already registered")

        hashed = await to_thread.run_sync(hash_password, password)
        user = User(
            username=username,
            email=email,
            password_hash=hashed,
            role="customer",
            is_active=True,
        )
        return await self.user_repo.create(user)

    async def authenticate(self, username: str, password: str) -> User | None:
        """Authenticate user credentials. Never reveals which part is wrong."""
        user = await self.db.scalar(select(User).where(User.username == username).with_for_update())
        hashed = user.password_hash if user else _DUMMY_PASSWORD_HASH
        valid = await to_thread.run_sync(verify_password, password, hashed)
        if user is None or not user.is_active:
            return None
        now = datetime.now(timezone.utc)
        if user.login_locked_until:
            if _as_utc(user.login_locked_until) > now:
                return None
            user.failed_logins = 0
            user.login_locked_until = None
        if not valid:
            user.failed_logins += 1
            if user.failed_logins >= 5:
                user.login_locked_until = now + timedelta(seconds=settings.LOGIN_LOCK_SECONDS)
            # The failed attempt must survive the API's intentional 401 response.
            await self.db.commit()
            return None
        user.failed_logins = 0
        return user

    async def create_tokens(self, user: User) -> dict:
        """Create access and refresh tokens for authenticated user."""
        now = datetime.now(timezone.utc)
        await self.db.execute(delete(RefreshSession).where(
            RefreshSession.user_id == user.id, RefreshSession.expires_at <= now,
        ))
        session = RefreshSession(
            id=uuid4(), user_id=user.id, token_id=uuid4(),
            expires_at=now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
        )
        self.db.add(session)
        return self._tokens(user, session.id, session.token_id, session.expires_at)

    async def rotate(self, token: str) -> dict:
        payload = decode_token(token, "refresh")
        session_id = token_identifier(payload, "sid")
        token_id = token_identifier(payload, "jti")
        replacement = uuid4()
        user = await self.user_repo.get_by_username(payload["sub"])
        if user is None:
            raise invalid_credentials()
        if not user.is_active:
            raise HTTPException(status_code=403, detail="Inactive user")
        active_session = (
            RefreshSession.id == session_id,
            RefreshSession.user_id == user.id,
            RefreshSession.expires_at > datetime.now(timezone.utc),
            RefreshSession.revoked_at.is_(None),
        )
        expires_at = await self.db.scalar(update(RefreshSession).where(
            *active_session, RefreshSession.token_id == token_id,
        ).values(token_id=replacement).returning(RefreshSession.expires_at))
        if expires_at is None:
            await self.db.execute(update(RefreshSession).where(*active_session).values(
                revoked_at=datetime.now(timezone.utc),
            ))
            await self.db.commit()
            raise invalid_credentials()
        return self._tokens(user, session_id, replacement, _as_utc(expires_at))

    async def revoke(self, token: str) -> None:
        payload = decode_token(token, "refresh")
        session_id = token_identifier(payload, "sid")
        await self.db.execute(update(RefreshSession).where(
            RefreshSession.id == session_id, RefreshSession.revoked_at.is_(None),
        ).values(revoked_at=datetime.now(timezone.utc)))

    @staticmethod
    def _tokens(user, session_id, token_id, expires_at) -> dict:
        claims = {"sub": user.username, "role": user.role, "sid": str(session_id)}
        access_token = create_access_token(claims)
        refresh_token = create_refresh_token({**claims, "jti": str(token_id)}, expires_at)
        return {
            "access_token": access_token,
            "token_type": "bearer",
            "expires_in": settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
            "refresh_token": refresh_token,
            "session_id": session_id,
            "user": user,
        }
