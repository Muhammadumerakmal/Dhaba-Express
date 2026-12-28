"""Authentication API routes."""

from fastapi import APIRouter, HTTPException, Request, Response, status
from sqlalchemy.exc import IntegrityError

from dhaba.backend.api.deps import DbDep, CurrentUser
from dhaba.backend.core.config import settings
from dhaba.backend.core.rate_limit import limit_auth_endpoint, limiter
from dhaba.backend.core.security import invalid_credentials
from dhaba.backend.services.auth import AuthService
from dhaba.backend.schemas.auth import (
    UserRegister,
    UserLogin,
    TokenResponse,
    UserResponse,
    RefreshRequest,
)

router = APIRouter(prefix="/auth", tags=["authentication"])
REFRESH_COOKIE = "__Secure-dhaba-refresh"


def require_cookie_origin(request: Request) -> None:
    if not settings.AUTH_REFRESH_COOKIE_ENABLED or request.headers.get("origin") not in settings.cors_origins:
        raise HTTPException(status_code=403, detail="Cookie authentication is unavailable for this origin")


def session_response(response: Response, tokens: dict, cookie: bool) -> dict:
    if cookie:
        response.set_cookie(
            REFRESH_COOKIE, tokens["refresh_token"], max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
            path="/auth", secure=True, httponly=True, samesite="strict",
        )
        tokens["refresh_token"] = None
    return tokens


def refresh_credential(request: Request, data: RefreshRequest) -> tuple[str, bool]:
    if data.refresh_token:
        return data.refresh_token, False
    require_cookie_origin(request)
    token = request.cookies.get(REFRESH_COOKIE)
    if not token:
        raise invalid_credentials()
    return token, True


@router.get("/me", response_model=UserResponse)
async def own_profile(user: CurrentUser):
    return user


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("5/minute")
async def register(request: Request, user_data: UserRegister, db: DbDep):
    """Register a new user account."""
    await limit_auth_endpoint(request, "5/minute")
    service = AuthService(db)
    try:
        user = await service.register(user_data.username, user_data.email, user_data.password)
        return user
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Username or email already registered") from exc


@router.post("/login", response_model=TokenResponse)
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def login(request: Request, response: Response, user_data: UserLogin, db: DbDep):
    """Authenticate user and return JWT tokens."""
    await limit_auth_endpoint(request, settings.RATE_LIMIT_AUTH)
    cookie = request.headers.get("x-dhaba-refresh") == "cookie"
    if cookie:
        require_cookie_origin(request)
    service = AuthService(db)
    user = await service.authenticate(user_data.username, user_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Wrong username or password",
        )
    if user_data.role is not None and user.role != user_data.role:
        raise HTTPException(status_code=403, detail="This account cannot sign in to this dashboard")
    return session_response(response, await service.create_tokens(user), cookie)


@router.post("/refresh-token", response_model=TokenResponse)
@limiter.limit("5/minute")
async def refresh_token(request: Request, response: Response, data: RefreshRequest, db: DbDep):
    """Consume a refresh token and return its replacement."""
    await limit_auth_endpoint(request, "5/minute")
    token, cookie = refresh_credential(request, data)
    return session_response(response, await AuthService(db).rotate(token), cookie)


@router.post("/logout", status_code=204)
@limiter.limit(settings.RATE_LIMIT_AUTH)
async def logout(request: Request, response: Response, data: RefreshRequest, db: DbDep):
    """Revoke the session and clear any HttpOnly refresh cookie."""
    await limit_auth_endpoint(request, settings.RATE_LIMIT_AUTH)
    try:
        token, _ = refresh_credential(request, data)
        await AuthService(db).revoke(token)
    except HTTPException as exc:
        if exc.status_code != 401:
            raise
    response.delete_cookie(REFRESH_COOKIE, path="/auth", secure=True, httponly=True, samesite="strict")
