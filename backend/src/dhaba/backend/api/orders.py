"""Customer order and checkout API routes."""

from datetime import datetime, timezone
from hashlib import sha256
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, HTTPException, Query, status

from dhaba.backend.api.deps import CustomerUser, DbDep
from dhaba.backend.core.provider_http import ProviderHttp
from dhaba.backend.schemas.order import OrderCancellationResponse, OrderCreate, OrderModify, OrderResponse
from dhaba.backend.services.order import OrderService
from dhaba.backend.services.weather import WeatherService

router = APIRouter(prefix="/orders", tags=["orders"])


@router.post("/quote")
async def quote_order(order_data: OrderCreate, db: DbDep, customer: CustomerUser, client: ProviderHttp):
    try:
        amounts, lines, _, _, extras_total = await OrderService(db, client).checkout(
            [item.model_dump() for item in order_data.items], order_data.pickup_delivery,
            order_data.delivery_address,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {
        **amounts,
        "customization_cents": extras_total,
        "items": [
            {"food_id": line.food_id, "quantity": line.quantity, "subtotal_cents": line.subtotal_cents}
            for line in lines
        ],
    }


@router.post("", response_model=OrderResponse, status_code=status.HTTP_201_CREATED)
async def place_order(order_data: OrderCreate, db: DbDep, customer: CustomerUser, client: ProviderHttp,
                      idempotency_key: Annotated[UUID | None, Header()] = None):
    fingerprint = None
    if idempotency_key is not None:
        # A price estimate is a guard for the first submission, not part of the order intent.
        excluded = {"expected_total_cents"}
        if order_data.special_instructions is None:
            excluded.add("special_instructions")
        payload = order_data.model_dump_json(exclude=excluded)
        fingerprint = sha256(payload.encode()).hexdigest()
    try:
        return await OrderService(db, client).place_order(
            user_id=customer.id,
            items=[item.model_dump() for item in order_data.items],
            pickup_delivery=order_data.pickup_delivery,
            delivery_address=order_data.delivery_address,
            payment_method=order_data.payment_method,
            expected_total_cents=order_data.expected_total_cents,
            special_instructions=order_data.special_instructions,
            checkout_key=idempotency_key,
            checkout_fingerprint=fingerprint,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("", response_model=list[OrderResponse])
async def get_orders(db: DbDep, customer: CustomerUser, status: str | None = None,
                     skip: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=100)):
    return await OrderService(db).get_user_orders(customer.id, status=status, skip=skip, limit=limit)


@router.get("/{order_id}", response_model=OrderResponse)
async def get_order(order_id: UUID, db: DbDep, customer: CustomerUser):
    return await OrderService(db).get_order(order_id, customer.id)


@router.post("/{order_id}/modify", response_model=OrderResponse)
async def modify_order(order_id: UUID, modify_data: OrderModify, db: DbDep, customer: CustomerUser):
    try:
        return await OrderService(db).modify_order(
            order_id, customer.id, modify_data.model_dump(exclude_none=True)
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{order_id}/cancel", response_model=OrderCancellationResponse)
async def cancel_order(order_id: UUID, db: DbDep, customer: CustomerUser):
    try:
        return await OrderService(db).cancel_order(order_id, customer.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/{order_id}/track")
async def track_order(order_id: UUID, db: DbDep, customer: CustomerUser, client: ProviderHttp):
    order = await OrderService(db).get_order(order_id, customer.id)
    estimate = await WeatherService(client).get_delivery_estimate() if order.pickup_delivery == "delivery" else None
    return {
        "order_id": str(order.id),
        "current_status": order.status,
        "last_updated": order.updated_at.isoformat(),
        "estimated_preparation_seconds": order.estimated_preparation_seconds,
        "estimated_ready_at": order.estimated_ready_at,
        "checked_at": datetime.now(timezone.utc),
        "preparation_block_reason": order.preparation_block_reason if order.status == "waiting" else None,
        "estimated_delivery_minutes": estimate["estimated_minutes"] if estimate else None,
        "is_live": True,
    }
