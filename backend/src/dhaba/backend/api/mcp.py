"""Read-only Streamable HTTP MCP tools with Dhaba account authorization."""

from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import HTTPException, Request
from mcp.server.fastmcp import Context, FastMCP
from mcp.server.fastmcp.exceptions import ToolError
from mcp.server.transport_security import TransportSecuritySettings
from mcp.types import ToolAnnotations
from pydantic import BaseModel, Field
from sqlalchemy.exc import SQLAlchemyError
from starlette.responses import JSONResponse
from starlette.routing import Route

from dhaba.backend.core.config import settings
from dhaba.backend.core.database import async_session_factory
from dhaba.backend.core.rate_limit import limit_authenticated_request
from dhaba.backend.core.security import get_token_user
from dhaba.backend.repositories.food import FoodRepository
from dhaba.backend.services.admin import AdminService
from dhaba.backend.services.menu import MenuService
from dhaba.backend.services.order import OrderService

read_only = ToolAnnotations(readOnlyHint=True, destructiveHint=False, idempotentHint=True, openWorldHint=False)


class SalesSummary(BaseModel):
    period_start: date
    period_end: date
    total_orders: int
    total_revenue_cents: int


@asynccontextmanager
async def tool_session(ctx: Context, role: str | None = None):
    request = ctx.request_context.request
    user = request.scope.get("state", {}).get("dhaba_mcp_user") if request is not None else None
    if user is None or (role is not None and user.role != role):
        raise ToolError("Insufficient permissions")
    try:
        async with async_session_factory() as db:
            yield db, user
    except HTTPException as exc:
        raise ToolError("Record not found" if exc.status_code == 404 else "Request denied") from None
    except SQLAlchemyError:
        raise ToolError("Database operation unavailable") from None


async def public_menu(ctx: Context, limit: Annotated[int, Field(ge=1, le=100)] = 30,
                      category_id: UUID | None = None) -> list[dict]:
    """List publicly available dishes and their prices in PKR minor units."""
    async with tool_session(ctx) as (db, _):
        foods = await FoodRepository(db).get_all(category_id=category_id, available_only=True, limit=limit)
        return [{"id": str(food.id), "name": food.name, "price_cents": food.price} for food in foods]


async def dish_availability(dish_id: UUID, ctx: Context) -> dict:
    """Read the public menu availability flag for a dish by its ID."""
    async with tool_session(ctx) as (db, _):
        food = await MenuService(db).get_food(dish_id)
        if food is None:
            raise ToolError("Dish not found")
        return {"id": str(food.id), "name": food.name, "available": food.is_available}


async def order_status(order_id: UUID, ctx: Context) -> dict:
    """Read the signed-in customer's own order status and fulfillment mode."""
    async with tool_session(ctx, "customer") as (db, user):
        order = await OrderService(db).get_order(order_id, user.id)
        return {"id": str(order.id), "status": order.status, "fulfillment": order.pickup_delivery}


async def sales_summary(date_from: date, date_to: date, ctx: Context) -> SalesSummary:
    """Read aggregate completed order totals for up to one year as an administrator."""
    if not 0 <= (date_to - date_from).days <= 366:
        raise ToolError("Choose an ordered date range of at most one year")
    async with tool_session(ctx, "admin") as (db, _):
        report = await AdminService(db).generate_report(date_from, date_to)
        return SalesSummary.model_validate(report)


@asynccontextmanager
async def mcp_lifespan():
    server = FastMCP(
        "Dhaba Express", streamable_http_path="/mcp", stateless_http=True, json_response=True,
        transport_security=TransportSecuritySettings(enable_dns_rebinding_protection=False,
                                                    max_request_body_size=32768),
    )
    for tool in (public_menu, dish_availability, order_status, sales_summary):
        server.add_tool(tool, annotations=read_only)
    app = server.streamable_http_app()
    async with server.session_manager.run():
        yield app


class AuthenticatedMcp:
    async def __call__(self, scope, receive, send):
        request = Request(scope, receive)
        origin = request.headers.get("origin")
        scheme, _, token = request.headers.get("authorization", "").partition(" ")
        try:
            if origin is not None and origin not in settings.cors_origins:
                raise HTTPException(status_code=403, detail="Origin is not allowed")
            if scheme.lower() != "bearer" or not token:
                raise HTTPException(status_code=401, detail="Bearer authentication is required",
                                    headers={"WWW-Authenticate": "Bearer"})
            async with async_session_factory() as db:
                user = await get_token_user(db, token)
                await limit_authenticated_request(request, str(user.id))
            request.state.dhaba_mcp_user = user
        except HTTPException as exc:
            await JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=exc.headers)(
                scope, receive, send,
            )
            return
        await request.app.state.mcp(scope, receive, send)


mcp_route = Route("/mcp", AuthenticatedMcp(), methods=["POST", "GET", "DELETE"])
