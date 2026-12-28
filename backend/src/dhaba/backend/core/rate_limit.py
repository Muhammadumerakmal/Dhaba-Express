"""Throttle authentication and sensitive requests across API workers."""

from datetime import datetime, timezone
from hashlib import sha256

from fastapi import HTTPException, Request
from limits import parse
from slowapi import Limiter
from slowapi.util import get_remote_address
from sqlalchemy import delete, func
from sqlalchemy.dialects.postgresql import insert

from dhaba.backend.core.config import settings
from dhaba.backend.core.database import async_session_factory
from dhaba.backend.models.rate_limit_bucket import RateLimitBucket

limiter = Limiter(key_func=get_remote_address, storage_uri=settings.RATE_LIMIT_STORAGE_URI)


async def _database_limit(scope: str, identity: str, rate: str) -> None:
    item = parse(rate)
    seconds = item.get_expiry()
    async with async_session_factory.begin() as db:
        now = await db.scalar(func.now())
        window = int(now.timestamp()) // seconds
        key = sha256(f"{scope}:{identity}:{rate}:{window}".encode()).hexdigest()
        expires = datetime.fromtimestamp((window + 1) * seconds, timezone.utc)
        statement = insert(RateLimitBucket).values(key=key, hits=1, expires_at=expires)
        hits = await db.scalar(statement.on_conflict_do_update(
            index_elements=[RateLimitBucket.key],
            set_={"hits": RateLimitBucket.hits + 1},
            where=RateLimitBucket.hits < item.amount,
        ).returning(RateLimitBucket.hits))
        # Keep expiration cleanup infrequent and bounded even under many distinct addresses.
        if hits == 1 and key.startswith("00"):
            expired = RateLimitBucket.__table__.select().with_only_columns(RateLimitBucket.key).where(
                RateLimitBucket.expires_at <= now,
            ).order_by(RateLimitBucket.expires_at).limit(1000)
            await db.execute(delete(RateLimitBucket).where(RateLimitBucket.key.in_(expired)))
    if hits is None:
        raise HTTPException(status_code=429, detail="Too many requests. Try again later.",
                            headers={"Retry-After": str(max(1, int((expires - now).total_seconds())))})


async def limit_auth_endpoint(request: Request, rate: str) -> None:
    if settings.database_rate_limits:
        await _database_limit(request.url.path, get_remote_address(request), rate)


async def limit_authenticated_request(request: Request, account_id: str) -> None:
    path = request.url.path.removeprefix("/api/v1")
    if path == "/admin/notifications/send":
        scope, rate = "notifications", "10/minute"
    elif request.method in {"POST", "PUT"} and (
        (path.startswith("/admin/orders/") and path.endswith("/status"))
        or path.startswith(("/payments/verify/", "/payments/sandbox/", "/admin/backups"))
        or path == "/payments/reconcile"
    ):
        scope, rate = "protected-write", settings.RATE_LIMIT_SENSITIVE
    elif path.startswith("/orders/") and path.endswith("/track"):
        scope, rate = "tracking", "60/minute"
    else:
        scope, rate = "authenticated", settings.RATE_LIMIT_DEFAULT
    if settings.database_rate_limits:
        await _database_limit(scope, account_id, rate)
    elif not limiter.limiter.hit(parse(rate), scope, account_id):
        raise HTTPException(status_code=429, detail="Too many requests. Try again later.")
