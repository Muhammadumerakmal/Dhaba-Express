"""Release regressions for rotating sessions, live updates and provider boundaries."""

import asyncio
from datetime import datetime, timedelta, timezone
from io import BytesIO
from uuid import uuid4

import httpx2
import pytest
from httpx import ASGITransport, AsyncClient
from fastapi import HTTPException
from PIL import Image
from sqlalchemy import update

from dhaba.backend import main
from dhaba.backend.api import mcp, websocket
from dhaba.backend.core.config import settings
from dhaba.backend.core import rate_limit
from dhaba.backend.core.provider_http import request_client
from dhaba.backend.core.security import create_access_token
from dhaba.backend.models.user import User
from dhaba.backend.services.auth import hash_password
from tests import test_audit_regressions

restaurant = test_audit_regressions.restaurant


async def sign_in(client, username):
    response = await client.post("/auth/login", json={"username": username, "password": "password123"})
    assert response.status_code == 200, response.text
    return response.json()


async def create_account(sessions, username, role="customer"):
    async with sessions.begin() as db:
        db.add(User(username=username, email=f"{username}@example.com", role=role,
                    password_hash=hash_password("password123"), is_active=True))


def authorization(credentials):
    return {"Authorization": f"Bearer {credentials['access_token']}"}


async def test_rotation_detects_replay_and_logout_revokes_access(client, setup_test_database):
    await create_account(setup_test_database, "rotation-user")
    first = await sign_in(client, "rotation-user")
    original = {"refresh_token": first["refresh_token"]}
    refreshed = await client.post("/auth/refresh-token", json=original)
    assert refreshed.status_code == 200, refreshed.text
    rotated = refreshed.json()
    assert rotated["refresh_token"] != first["refresh_token"]
    assert rotated["session_id"] == first["session_id"]
    assert (await client.post("/auth/refresh-token", json=original)).status_code == 401
    assert (await client.get("/auth/me", headers=authorization(rotated))).status_code == 401
    active = await sign_in(client, "rotation-user")
    assert (await client.get("/auth/me", headers=authorization(active))).status_code == 200
    assert (await client.post("/auth/logout", json={"refresh_token": active["refresh_token"]})).status_code == 204
    assert (await client.get("/auth/me", headers=authorization(active))).status_code == 401


@pytest.mark.postgresql
async def test_concurrent_refresh_consumes_one_token(client, setup_test_database, postgresql_url):
    if postgresql_url is None:
        pytest.skip("Requires an isolated PostgreSQL database")
    await create_account(setup_test_database, "race-refresh")
    first = await sign_in(client, "race-refresh")
    payload = {"refresh_token": first["refresh_token"]}
    responses = await asyncio.gather(*(client.post("/auth/refresh-token", json=payload) for _ in range(2)))
    assert sorted(response.status_code for response in responses) == [200, 401]
    winner = next(response.json() for response in responses if response.status_code == 200)
    assert (await client.get("/auth/me", headers=authorization(winner))).status_code == 401


@pytest.mark.postgresql
async def test_database_limit_is_atomic_across_requests(setup_test_database, postgresql_url, monkeypatch):
    if postgresql_url is None:
        pytest.skip("Requires an isolated PostgreSQL database")
    monkeypatch.setattr(rate_limit, "async_session_factory", setup_test_database)
    results = await asyncio.gather(*(rate_limit._database_limit("test", "customer", "3/hour") for _ in range(8)),
                                   return_exceptions=True)
    assert results.count(None) == 3
    assert all(isinstance(result, HTTPException) and result.status_code == 429 for result in results if result)


async def test_five_consecutive_failures_lock_and_success_resets(client, setup_test_database):
    await create_account(setup_test_database, "lockout-user")
    invalid = {"username": "lockout-user", "password": "wrong"}
    for _ in range(5):
        response = await client.post("/auth/login", json=invalid)
        assert response.status_code == 401
        assert response.json()["detail"] == "Wrong username or password"
    locked = await client.post("/auth/login", json={**invalid, "password": "password123"})
    assert locked.status_code == 401 and locked.json()["detail"] == response.json()["detail"]
    async with setup_test_database.begin() as db:
        await db.execute(update(User).where(User.username == "lockout-user").values(
            login_locked_until=datetime.now(timezone.utc) - timedelta(seconds=1),
        ))
    await sign_in(client, "lockout-user")
    assert (await client.post("/auth/login", json=invalid)).status_code == 401
    await sign_in(client, "lockout-user")


async def test_http_only_cookie_requires_an_approved_origin(client, setup_test_database, monkeypatch):
    await create_account(setup_test_database, "cookie-user")
    monkeypatch.setattr(settings, "AUTH_REFRESH_COOKIE_ENABLED", True)
    monkeypatch.setattr(settings, "CORS_ORIGINS", "https://shop.example.test")
    headers = {"Origin": "https://shop.example.test", "X-Dhaba-Refresh": "cookie"}
    async with AsyncClient(transport=ASGITransport(app=main.app), base_url="https://api.example.test") as browser:
        logged_in = await browser.post("/auth/login", headers=headers,
                                       json={"username": "cookie-user", "password": "password123"})
        assert logged_in.status_code == 200 and logged_in.json()["refresh_token"] is None
        cookie = logged_in.headers["set-cookie"].lower()
        assert all(attribute in cookie for attribute in ("httponly", "samesite=strict", "secure", "path=/auth"))
        assert (await browser.post("/auth/refresh-token", json={})).status_code == 403
        refreshed = await browser.post("/auth/refresh-token", json={}, headers=headers)
        assert refreshed.status_code == 200 and refreshed.json()["refresh_token"] is None
        assert (await browser.post("/auth/logout", json={}, headers=headers)).status_code == 204
        assert (await browser.get("/auth/me", headers=authorization(refreshed.json()))).status_code == 401


async def test_sandbox_failure_retry_ownership_and_cash_boundaries(client, setup_test_database, monkeypatch, restaurant):
    monkeypatch.setattr(settings, "PAYMENT_SANDBOX_ENABLED", True)
    monkeypatch.delenv("VERCEL_ENV", raising=False)
    await create_account(setup_test_database, "sandbox-owner")
    await create_account(setup_test_database, "sandbox-other")
    await create_account(setup_test_database, "sandbox-admin", "admin")
    owner = authorization(await sign_in(client, "sandbox-owner"))
    other = authorization(await sign_in(client, "sandbox-other"))
    admin = authorization(await sign_in(client, "sandbox-admin"))
    kitchen = {"Authorization": "Bearer " + create_access_token({"sub": "kitchen"})}
    food_id, _, _ = restaurant
    order = await client.post("/orders", headers=owner, json={
        "items": [{"food_id": str(food_id), "quantity": 1}], "pickup_delivery": "pickup",
        "payment_method": "sandbox", "special_instructions": "Please pack separately",
    })
    assert order.status_code == 201, order.text
    assert order.json()["special_instructions"] == "Please pack separately"
    order_id = order.json()["id"]
    route = f"/payments/sandbox/{order_id}"
    payload = {"outcome": "fail", "request_key": str(uuid4())}
    assert (await client.post(route, headers=other, json=payload)).status_code == 404
    failed = await client.post(route, headers=owner, json=payload)
    assert failed.status_code == 200 and failed.json()["status"] == "failed"
    replay = await client.post(route, headers=owner, json=payload)
    assert replay.json() == failed.json()
    assert (await client.post(route, headers=owner, json={**payload, "outcome": "succeed"})).status_code == 409
    assert (await client.post(f"/kitchen/orders/{order_id}/start", headers=kitchen)).status_code == 409
    paid = await client.post(route, headers=owner, json={"outcome": "succeed", "request_key": str(uuid4())})
    assert paid.status_code == 200 and paid.json()["status"] == "paid"
    assert not (await client.get(f"/payments/pending?order_id={order_id}", headers=admin)).json()
    assert (await client.post(f"/kitchen/orders/{order_id}/start", headers=kitchen)).status_code == 200


async def test_order_sse_denies_foreign_orders_and_emits_persisted_status(client, setup_test_database, monkeypatch, restaurant):
    await create_account(setup_test_database, "stream-owner")
    await create_account(setup_test_database, "stream-other")
    owner = authorization(await sign_in(client, "stream-owner"))
    other = authorization(await sign_in(client, "stream-other"))
    food_id, _, _ = restaurant
    order = await client.post("/orders", headers=owner, json={
        "items": [{"food_id": str(food_id), "quantity": 1}], "pickup_delivery": "pickup",
    })
    order_id = order.json()["id"]
    path = f"/api/v1/orders/{order_id}/events"
    assert (await client.get(path)).status_code == 401
    assert (await client.get(path, headers=other)).status_code == 404
    monkeypatch.setattr(websocket, "POLL_SECONDS", 0.01)
    monkeypatch.setattr(websocket, "HEARTBEAT_SECONDS", 0)
    monkeypatch.setattr(websocket, "STREAM_SECONDS", 0.06)
    response = await client.get(path, headers=owner)
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/event-stream")
    assert "event: order-status" in response.text and '"status": "waiting"' in response.text
    assert ": heartbeat" in response.text
    assert (await client.post(f"/orders/{order_id}/cancel", headers=owner)).status_code == 200
    assert '"status": "cancelled"' in (await client.get(path, headers=owner)).text


async def test_mcp_transport_authentication_and_private_tools(client, setup_test_database, monkeypatch):
    await create_account(setup_test_database, "mcp-customer")
    await create_account(setup_test_database, "mcp-admin", "admin")
    customer = {"Authorization": "Bearer " + create_access_token({"sub": "mcp-customer"})}
    admin = {"Authorization": "Bearer " + create_access_token({"sub": "mcp-admin"})}
    monkeypatch.setattr(mcp, "async_session_factory", setup_test_database)

    async def rpc(method, params, headers):
        return await client.post("/mcp", json={"jsonrpc": "2.0", "id": 1, "method": method, "params": params},
                                 headers={"Accept": "application/json, text/event-stream", **headers})

    async with main.lifespan(main.app):
        assert (await rpc("tools/list", {}, {})).status_code == 401
        assert (await rpc("tools/list", {}, {**customer, "Origin": "https://foreign.example"})).status_code == 403
        tools = (await rpc("tools/list", {}, customer)).json()["result"]["tools"]
        assert {tool["name"] for tool in tools} == {"public_menu", "dish_availability", "order_status", "sales_summary"}
        sale = {"name": "sales_summary", "arguments": {"date_from": "2026-01-01", "date_to": "2026-01-07"}}
        assert (await rpc("tools/call", sale, customer)).json()["result"]["isError"]
        report = (await rpc("tools/call", sale, admin)).json()["result"]
        assert not report.get("isError"), report
        assert report["structuredContent"]["total_orders"] == 0
        private = {"name": "order_status", "arguments": {"order_id": str(uuid4())}}
        assert (await rpc("tools/call", private, customer)).json()["result"]["isError"]


async def test_image_upload_validates_and_uses_provider(client, setup_test_database, monkeypatch, restaurant):
    from pydantic import SecretStr

    await create_account(setup_test_database, "images-admin", "admin")
    await create_account(setup_test_database, "images-customer")
    admin = authorization(await sign_in(client, "images-admin"))
    customer = authorization(await sign_in(client, "images-customer"))
    food_id, _, _ = restaurant
    route = f"/admin/menu/foods/{food_id}/image"
    monkeypatch.setattr(settings, "CLOUDINARY_CLOUD_NAME", "fixture")
    monkeypatch.setattr(settings, "CLOUDINARY_API_KEY", SecretStr("test-key"))
    monkeypatch.setattr(settings, "CLOUDINARY_API_SECRET", SecretStr("test-secret"))
    assert (await client.put(route, headers={**customer, "Content-Type": "image/png"}, content=b"x")).status_code == 403
    assert (await client.put(route, headers={**admin, "Content-Type": "image/svg+xml"}, content=b"<svg/>")).status_code == 415
    assert (await client.put(route, headers={**admin, "Content-Type": "image/png"}, content=b"bad")).status_code == 422
    assert (await client.put(route, headers={**admin, "Content-Type": "image/png"}, content=b"x" * (2**21 + 1))).status_code == 413
    image = BytesIO()
    Image.new("RGB", (8, 8)).save(image, format="PNG")

    async def cloudinary(request):
        assert request.url.host == "api.cloudinary.com"
        data = (await request.aread()).split(b'name="public_id"\r\n\r\n', 1)[1]
        public_id = data.split(b"\r\n", 1)[0].decode()
        assert b"dish.webp" in await request.aread()
        return httpx2.Response(200, json={"public_id": public_id, "version": 1})

    async with httpx2.AsyncClient(transport=httpx2.MockTransport(cloudinary)) as provider:
        monkeypatch.setitem(main.app.dependency_overrides, request_client, lambda: provider)
        response = await client.put(route, headers={**admin, "Content-Type": "image/png"}, content=image.getvalue())
        assert response.status_code == 200, response.text
        assert response.json()["image_url"].startswith("https://res.cloudinary.com/fixture/")
