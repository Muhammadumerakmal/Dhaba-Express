"""Customer order status from committed database state."""

import asyncio
import json
import logging
from time import monotonic
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.responses import StreamingResponse
from sqlalchemy.exc import SQLAlchemyError

from dhaba.backend.api.deps import CustomerUser, DbDep
from dhaba.backend.core.config import settings
from dhaba.backend.core.database import async_session_factory
from dhaba.backend.core.security import get_token_user, oauth2_scheme
from dhaba.backend.services.order import FINAL_STATUSES, OrderService

router = APIRouter(prefix="/ws", tags=["websocket"])
stream_router = APIRouter(prefix="/orders", tags=["orders"])
logger = logging.getLogger(__name__)
POLL_SECONDS = 2
HEARTBEAT_SECONDS = 15
STREAM_SECONDS = 55


def order_snapshot(order) -> dict:
    return {
        "order_id": str(order.id), "status": order.status,
        "updated_at": order.updated_at.isoformat(),
        "preparation_block_reason": order.preparation_block_reason if order.status == "waiting" else None,
        "estimated_preparation_seconds": order.estimated_preparation_seconds,
        "estimated_ready_at": ready_at.isoformat() if (ready_at := order.estimated_ready_at) else None,
        "payment_status": order.payment_status,
    }


async def read_snapshot(order_id: UUID, token: str) -> dict:
    async with async_session_factory() as db:
        user = await get_token_user(db, token)
        if user.role != "customer":
            raise HTTPException(status_code=403)
        return order_snapshot(await OrderService(db).get_order(order_id, user.id))


async def stream_snapshots(order_id: UUID, token: str, initial: dict):
    previous = initial
    yield f"event: order-status\ndata: {json.dumps(initial)}\n\n"
    deadline = monotonic() + STREAM_SECONDS
    heartbeat = monotonic() + HEARTBEAT_SECONDS
    while previous["status"] not in FINAL_STATUSES and monotonic() < deadline:
        await asyncio.sleep(POLL_SECONDS)
        try:
            latest = await read_snapshot(order_id, token)
        except HTTPException:
            return
        except SQLAlchemyError as exc:
            logger.warning("Tracking database unavailable: %s", type(exc).__name__)
            return
        if latest != previous:
            yield f"event: order-status\ndata: {json.dumps(latest)}\n\n"
            previous = latest
        elif monotonic() >= heartbeat:
            yield ": heartbeat\n\n"
            heartbeat = monotonic() + HEARTBEAT_SECONDS


@stream_router.get("/{order_id}/events", response_class=StreamingResponse)
async def order_events(order_id: UUID, customer: CustomerUser, db: DbDep,
                       token: Annotated[str, Depends(oauth2_scheme)]):
    """Stream current and changed snapshots of a customer's order."""
    first = order_snapshot(await OrderService(db).get_order(order_id, customer.id))
    return StreamingResponse(stream_snapshots(order_id, token, first), media_type="text/event-stream", headers={
        "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
    })


@router.websocket("/orders/{order_id}")
async def websocket_order_tracking(websocket: WebSocket, order_id: UUID):
    protocols = websocket.scope.get("subprotocols", [])
    browser_protocol = len(protocols) == 2 and protocols[0] == "dhaba-orders"
    token = protocols[1] if browser_protocol else websocket.cookies.get("access_token")
    if not token and settings.WS_ALLOW_QUERY_TOKEN:
        token = websocket.query_params.get("token")
    origin = websocket.headers.get("origin")
    if not token or (origin and origin not in settings.cors_origins):
        await websocket.close(code=1008)
        return

    try:
        previous = await read_snapshot(order_id, token)
        await websocket.accept(subprotocol="dhaba-orders" if browser_protocol else None)
        await websocket.send_json(previous)
        heartbeat = monotonic() + HEARTBEAT_SECONDS
        while True:
            try:
                event = await asyncio.wait_for(websocket.receive(), timeout=POLL_SECONDS)
            except TimeoutError:
                latest = await read_snapshot(order_id, token)
                if latest != previous:
                    await websocket.send_json(latest)
                    previous = latest
                elif monotonic() >= heartbeat:
                    await websocket.send_json({"type": "heartbeat"})
                    heartbeat = monotonic() + HEARTBEAT_SECONDS
                continue
            if event["type"] == "websocket.disconnect":
                return
            await websocket.close(code=1008)
            return
    except HTTPException:
        await websocket.close(code=1008)
    except SQLAlchemyError as exc:
        logger.warning("Tracking database unavailable: %s", type(exc).__name__)
        await websocket.close(code=1011)
    except WebSocketDisconnect:
        return
