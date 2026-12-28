"""Dhaba Express V1 FastAPI application entry point."""

import logging
from contextlib import asynccontextmanager
from datetime import datetime, timezone

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from slowapi.errors import RateLimitExceeded
from starlette.exceptions import HTTPException as StarletteHTTPException

from dhaba.backend.core.config import settings
from dhaba.backend.core.database import engine
from dhaba.backend.core.provider_http import provider_client
from dhaba.backend.core.rate_limit import limiter
from dhaba.backend.models.operational_task import OperationalTask
from dhaba.backend.models.order import Order
from dhaba.backend.models.food import Food
from dhaba.backend.models.payment import SandboxPaymentAttempt
from dhaba.backend.models.rate_limit_bucket import RateLimitBucket
from dhaba.backend.models.refresh_session import RefreshSession
from dhaba.backend.models.user import User

# Import API routers
from dhaba.backend.api.auth import router as auth_router
from dhaba.backend.api.menu import admin_router as admin_menu_router, router as menu_router
from dhaba.backend.api.orders import router as orders_router
from dhaba.backend.api.payments import router as payments_router
from dhaba.backend.api.kitchen import router as kitchen_router
from dhaba.backend.api.inventory import admin_router as admin_inventory_router, router as inventory_router
from dhaba.backend.api.delivery import admin_router as admin_delivery_router, router as delivery_router
from dhaba.backend.api.weather import router as weather_router
from dhaba.backend.api.support import router as support_router
from dhaba.backend.api.admin import router as admin_router
from dhaba.backend.api.backups import router as backup_router
from dhaba.backend.api.notifications import router as notification_router
from dhaba.backend.api.reviews import router as review_router
from dhaba.backend.api.staff import router as staff_router
from dhaba.backend.api.websocket import router as websocket_router, stream_router
from dhaba.backend.api.mcp import mcp_lifespan, mcp_route

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)
logging.getLogger("httpx2").setLevel(logging.WARNING)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Dispose of pooled database connections on shutdown. Alembic manages schema."""
    try:
        async with provider_client() as client, mcp_lifespan() as mcp:
            app.state.provider_http = client
            app.state.mcp = mcp
            yield
    finally:
        await engine.dispose()


app = FastAPI(
    title="Dhaba Express V1 API",
    description="Full-stack restaurant ordering and management system",
    version="0.1.0",
    lifespan=lifespan,
)
app.state.limiter = limiter


def error_response(request: Request, code: int, detail, headers=None):
    return JSONResponse(status_code=code, headers=headers, content={
        "detail": detail, "path": request.url.path, "timestamp": datetime.now(timezone.utc).isoformat(),
    })


@app.exception_handler(StarletteHTTPException)
async def http_error(request: Request, exc: StarletteHTTPException):
    return error_response(request, exc.status_code, exc.detail, exc.headers)


@app.exception_handler(RequestValidationError)
async def validation_error(request: Request, exc: RequestValidationError):
    return error_response(request, 422, [
        {"loc": item["loc"], "msg": item["msg"], "type": item["type"]} for item in exc.errors()
    ])


@app.exception_handler(RateLimitExceeded)
async def rate_limit_error(request: Request, _exc: RateLimitExceeded):
    return error_response(request, 429, "Too many requests. Try again later.")


@app.exception_handler(IntegrityError)
async def database_conflict(request: Request, _exc: IntegrityError):
    return error_response(request, 409, "The requested change conflicts with stored data")


@app.exception_handler(SQLAlchemyError)
async def database_error(request: Request, exc: SQLAlchemyError):
    logger.error("Database operation failed: %s", type(exc).__name__)
    return error_response(request, 503, "Database operation unavailable")

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def protect_http_responses(request: Request, call_next):
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.scheme == "https":
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    if request.url.path.startswith("/auth/") or "authorization" in request.headers:
        response.headers.setdefault("Cache-Control", "no-store")
    return response


# Include API routers
app.include_router(auth_router)
for router in (
    menu_router, orders_router, payments_router, kitchen_router, inventory_router,
    delivery_router, weather_router, support_router, admin_router, admin_menu_router,
    admin_inventory_router, admin_delivery_router, backup_router, notification_router, review_router, staff_router,
    stream_router,
):
    app.include_router(router, prefix="/api/v1")
    app.include_router(router, include_in_schema=False)
app.include_router(websocket_router)
app.router.routes.append(mcp_route)


@app.get("/")
async def root():
    """Health check endpoint."""
    return {"message": "Dhaba Express V1 API", "status": "running"}


@app.get("/health")
async def health():
    """Check database connectivity and the order and staff schemas without reading records."""
    try:
        async with engine.connect() as connection:
            await connection.execute(
                select(Order, OperationalTask).select_from(Order).outerjoin(OperationalTask).limit(0)
            )
            await connection.execute(select(User, RefreshSession).join(RefreshSession).limit(0))
            await connection.execute(select(Food.image_url).limit(0))
            await connection.execute(select(SandboxPaymentAttempt.id).limit(0))
            await connection.execute(select(RateLimitBucket.key).limit(0))
    except SQLAlchemyError as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc
    return {"status": "healthy"}


@app.get("/api/v1/config/features", tags=["configuration"])
@app.get("/config/features", include_in_schema=False)
async def public_feature_configuration():
    """Expose only public launch capabilities so the storefront can fail closed."""
    features = {
        "delivery_enabled": settings.delivery_configured,
        "weather_estimates_enabled": settings.WEATHER_ESTIMATES_ENABLED,
    }
    if settings.sandbox_payments:
        features["sandbox_payments_enabled"] = True
    if settings.image_uploads:
        features["image_uploads_enabled"] = True
    return features
