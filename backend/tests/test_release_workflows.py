"""API acceptance coverage for review, inbox, exports and admin controls."""

from io import BytesIO
import asyncio
import hashlib
import json
import os
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from tempfile import gettempdir
from types import SimpleNamespace
from uuid import UUID, uuid4
from xml.etree import ElementTree as ET
from zipfile import ZipFile

from sqlalchemy import select
from pydantic import SecretStr
import pytest
from uvicorn import Config

from dhaba.backend.models.audit_log import AuditLog
from dhaba.backend.services import backup
from dhaba.backend.core.config import settings
from dhaba.backend.core.security import create_access_token
from dhaba.backend.main import app
from tests.test_audit_regressions import auth, cart, login, restaurant


def test_uvicorn_custom_loop_creates_selector_loop():
    config = Config(app, loop="dhaba.backend.core.event_loop:selector_loop")
    with asyncio.Runner(loop_factory=config.get_loop_factory()) as runner:
        assert isinstance(runner.get_loop(), asyncio.SelectorEventLoop)


async def test_verified_review_visibility_and_moderation(client, restaurant, setup_test_database):
    food, option, _ = restaurant
    owner = auth((await login(client, "customer"))["access_token"])
    outsider = auth((await login(client, "other"))["access_token"])
    staff = auth((await login(client, "kitchen"))["access_token"])
    admin = auth((await login(client, "admin"))["access_token"])
    order = (await client.post("/api/v1/orders", headers=owner, json=cart(food, option, 1, method="pickup"))).json()
    review_path = f"/api/v1/orders/{order['id']}/review"
    data = {"rating": 5, "comment": "Naan was fresh."}
    assert (await client.post(review_path, headers=owner, json=data)).status_code == 409
    assert (await client.post(review_path, headers=outsider, json=data)).status_code == 404
    kitchen_path = f"/api/v1/kitchen/orders/{order['id']}"
    assert (await client.post(f"{kitchen_path}/start", headers=staff)).status_code == 200
    for status in ("cooked", "ready"):
        response = await client.post(f"{kitchen_path}/update-status", headers=staff, json={"status": status})
        assert response.status_code == 200, response.text
    response = await client.put(f"/api/v1/admin/orders/{order['id']}/status", headers=admin, json={"status": "picked_up"})
    assert response.status_code == 200, response.text

    review = await client.post(review_path, headers=owner, json=data)
    assert review.status_code == 201, review.text
    assert (await client.post(review_path, headers=owner, json=data)).status_code == 409
    assert (await client.get("/api/v1/reviews", headers=outsider)).json() == []
    visible = (await client.get("/api/v1/menu/reviews")).json()
    assert len(visible) == 1
    assert {key: visible[0][key] for key in data} == data
    assert "order_id" not in visible[0]

    moderation = f"/api/v1/admin/reviews/{review.json()['id']}"
    assert (await client.put(moderation, headers=owner, json={"status": "hidden"})).status_code == 403
    assert (await client.put(moderation, headers=admin, json={"status": "hidden"})).status_code == 200
    assert (await client.get("/api/v1/menu/reviews")).json() == []
    assert (await client.put(moderation, headers=admin, json={"status": "removed"})).status_code == 200
    assert (await client.put(moderation, headers=admin, json={"status": "visible"})).status_code == 409
    async with setup_test_database() as db:
        logs = (await db.scalars(select(AuditLog).where(AuditLog.action == "review_moderated"))).all()
        assert {row.details["after"] for row in logs} == {"hidden", "removed"}


async def test_durable_inbox_read_isolation_and_low_stock_alert(client, restaurant):
    food, option, ingredient = restaurant
    owner_token = await login(client, "customer")
    owner = auth(owner_token["access_token"])
    outsider = auth((await login(client, "other"))["access_token"])
    admin = auth((await login(client, "admin"))["access_token"])
    payload = {"title": "New menu", "message": "Naan is available.", "target_users": [owner_token["user"]["id"]]}
    send = "/api/v1/admin/notifications/send"
    assert (await client.post(send, headers=owner, json=payload)).status_code == 403
    assert (await client.post(send, headers=admin, json={**payload, "type": "sms"})).status_code == 400
    assert (await client.post(send, headers=admin, json={**payload, "target_users": [str(uuid4())]})).status_code == 400
    assert (await client.post(send, headers=admin, json=payload)).json() == {"recipient_count": 1}

    placed = await client.post("/api/v1/orders", headers=owner, json=cart(food, option, 3))
    assert placed.status_code == 201, placed.text
    inbox = (await client.get("/api/v1/notifications?unread_only=true", headers=owner)).json()
    assert {entry["title"] for entry in inbox} == {"New menu", "Order update"}
    assert (await client.get("/api/v1/notifications", headers=outsider)).json() == []
    path = f"/api/v1/notifications/{inbox[0]['id']}/read"
    assert (await client.put(path, headers=outsider)).status_code == 404
    first = (await client.put(path, headers=owner)).json()
    assert first["read_at"]
    assert (await client.put(path, headers=owner)).json()["read_at"] == first["read_at"]
    assert len((await client.get("/api/v1/notifications?unread_only=true", headers=owner)).json()) == 1

    # Remaining stock is 49, so crossing the threshold emits one alert.
    alerts = (await client.get("/api/v1/notifications", headers=admin)).json()
    assert [entry["title"] for entry in alerts] == ["Low stock"]
    assert (await client.put(f"/api/v1/admin/ingredients/{ingredient}", headers=admin,
                             json={"current_stock": 48})).status_code == 200
    assert len((await client.get("/api/v1/notifications", headers=admin)).json()) == 1


async def test_cash_delegation_and_revocation(client, restaurant):
    food, option, _ = restaurant
    owner = auth((await login(client, "customer"))["access_token"])
    staff_account = await login(client, "kitchen")
    staff = auth(staff_account["access_token"])
    admin = auth((await login(client, "admin"))["access_token"])
    placed = await client.post("/api/v1/orders", headers=owner, json=cart(food, option))
    assert placed.status_code == 201, placed.text
    pending = "/api/v1/payments/pending"
    assert (await client.get(pending, headers=staff)).status_code == 403
    assert (await client.get(pending, headers=owner)).status_code == 403
    permission = f"/api/v1/admin/staff/{staff_account['user']['id']}/cash-permission"
    assert (await client.put(permission, headers=staff, json={"can_verify_cash": True})).status_code == 403
    assert (await client.put(permission, headers=admin, json={"can_verify_cash": True})).status_code == 200
    payment = (await client.get(pending, headers=staff)).json()[0]
    checked = await client.post(f"/api/v1/payments/verify/{payment['id']}?record_only=true", headers=staff)
    assert checked.json()["status"] == "verified"
    receipt = await client.post(f"/api/v1/payments/verify/{payment['id']}", headers=staff)
    assert receipt.json()["status"] == "paid"
    assert (await client.get(pending, headers=staff)).json() == []
    assert (await client.put(permission, headers=admin, json={"can_verify_cash": False})).status_code == 200
    assert (await client.get(pending, headers=staff)).status_code == 403


async def test_catalog_options_and_real_downloads(client, restaurant):
    food, option, _ = restaurant
    admin = auth((await login(client, "admin"))["access_token"])
    customer = auth((await login(client, "customer"))["access_token"])
    category = (await client.get("/api/v1/admin/menu/categories", headers=admin)).json()[0]
    update = await client.put(f"/api/v1/admin/menu/categories/{category['id']}", headers=admin,
                              json={"name": "Main dishes", "is_active": True})
    assert update.status_code == 200, update.text
    assert update.json()["name"] == "Main dishes"
    option_path = f"/api/v1/admin/menu/foods/{food}/customizations/{option}"
    option_data = {"name": "Former topping", "price_delta": 50, "is_required": False, "is_active": False}
    assert (await client.put(option_path, headers=customer, json=option_data)).status_code == 403
    assert (await client.put(option_path, headers=admin, json=option_data)).status_code == 200
    assert (await client.get(f"/api/v1/menu/foods/{food}")).json()["customizations"] == []
    listing = (await client.get("/api/v1/admin/menu/foods", headers=admin)).json()
    assert listing[0]["customizations"][0]["is_active"] is False

    reports = "/api/v1/admin/reports"
    assert (await client.get(reports, headers=customer)).status_code == 403
    report = (await client.get(reports, headers=admin)).json()
    assert report["inventory_status"][0]["name"] == "Flour"
    assert report["sales_trend"] == []
    pdf = await client.get(f"{reports}?format=pdf", headers=admin)
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.content.startswith(b"%PDF-1.4")
    startxref = int(pdf.content.rsplit(b"startxref\n", 1)[1].splitlines()[0])
    assert pdf.content[startxref:startxref + 4] == b"xref"
    workbook = await client.get(f"{reports}?format=excel", headers=admin)
    assert "spreadsheetml" in workbook.headers["content-type"]
    with ZipFile(BytesIO(workbook.content)) as archive:
        assert archive.testzip() is None
        sheet = ET.fromstring(archive.read("xl/worksheets/sheet1.xml"))
        ns = {"x": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
        assert "Flour" in [text.text for text in sheet.findall(".//x:t", ns)]
        assert sheet.findall(".//x:f", ns) == []


async def test_audit_history_search_and_pagination(client, restaurant, setup_test_database):
    admin = await login(client, "admin")
    kitchen = await login(client, "kitchen")
    order_id = uuid4()
    now = datetime.now(timezone.utc)
    async with setup_test_database() as db:
        db.add_all([
            AuditLog(user_id=UUID(kitchen["user"]["id"]), action="order_status_updated",
                     target_table="orders", target_id=order_id, created_at=now - timedelta(days=1)),
            AuditLog(user_id=UUID(admin["user"]["id"]), action="staff_created",
                     target_table="users", target_id=uuid4(), created_at=now),
        ])
        await db.commit()

    path = "/api/v1/admin/audit"
    headers = auth(admin["access_token"])
    assert (await client.get(path, headers=auth(kitchen["access_token"]))).status_code == 403
    first = await client.get(path, headers=headers, params={"limit": 1})
    assert [entry["action"] for entry in first.json()] == ["staff_created"]
    second = await client.get(path, headers=headers, params={"limit": 1, "offset": 1})
    assert [entry["target_id"] for entry in second.json()] == [str(order_id)]

    for keyword in ("Order  status", "order_status", "kitchen", str(order_id), f"#{order_id.hex[:8]}"):
        response = await client.get(path, headers=headers, params={"q": keyword, "target": "orders"})
        assert response.status_code == 200
        entries = response.json()
        assert [entry["target_id"] for entry in entries] == [str(order_id)]
        assert entries[0]["actor_username"] == "kitchen"
        assert datetime.fromisoformat(entries[0]["created_at"]).utcoffset() == timedelta(0)

    for params in ({"q": "kitchen", "target": "users"}, {"q": "%"}):
        assert (await client.get(path, headers=headers, params=params)).json() == []


async def test_backup_endpoints_require_admin_and_report_disabled_config(client, restaurant, monkeypatch, setup_test_database):
    from dhaba.backend.core.config import settings

    monkeypatch.setattr(settings, "BACKUP_DIRECTORY", None)
    outsider = auth((await login(client, "customer"))["access_token"])
    admin = auth((await login(client, "admin"))["access_token"])
    path = "/api/v1/admin/backups"
    restore = f"{path}/{uuid4()}/restore"
    assert (await client.get(path, headers=outsider)).status_code == 403
    assert (await client.post(restore, headers=outsider, json={"destination_database": "dhaba_restore_test"})).status_code == 403
    assert (await client.post(path, headers=admin)).status_code == 503
    assert (await client.post(restore, headers=admin, json={"destination_database": "dhaba_restore_test"})).status_code == 503
    async with setup_test_database() as db:
        actions = set(await db.scalars(select(AuditLog.action).where(AuditLog.target_table == "backups")))
        assert actions == {"backup_failed", "restore_failed"}


@pytest.fixture
def backup_catalog_directory():
    directory = Path(gettempdir()) / f"dhaba-backup-catalog-{uuid4()}"
    # Keep the parent ACL on Windows. Python's 0700 mode can deny access under a restricted token.
    directory.mkdir(mode=0o777 if os.name == "nt" else 0o700)
    try:
        yield directory
    finally:
        for file in directory.iterdir():
            file.unlink()
        directory.rmdir()


async def test_backup_catalog_filters_unusable_entries_and_restore_rejects_corruption(
    client, restaurant, monkeypatch, backup_catalog_directory, setup_test_database,
):
    source = "postgresql+psycopg://tester@127.0.0.1/dhaba_backup_test"
    target = "postgresql+psycopg://tester@127.0.0.1/dhaba_restore_test"
    monkeypatch.setattr(settings, "DATABASE_URL", source)
    monkeypatch.setattr(settings, "BACKUP_RESTORE_DATABASE_URL", SecretStr(target))
    monkeypatch.setattr(settings, "BACKUP_DIRECTORY", str(backup_catalog_directory))
    admin = auth((await login(client, "admin"))["access_token"])
    archive_content = b"test fixture for archive metadata checks"

    def add_entry(*, archive=None, **overrides):
        backup_id = uuid4()
        manifest = {
            "id": str(backup_id), "created_at": "2026-12-26T21:00:00+05:00",
            "size_bytes": len(archive_content), "sha256": hashlib.sha256(archive_content).hexdigest(),
            "database": "dhaba_backup_test", "record_counts": {"foods": 1}, **overrides,
        }
        (backup_catalog_directory / f"{backup_id}.json").write_text(json.dumps(manifest), encoding="utf-8")
        if archive is not None:
            (backup_catalog_directory / f"{backup_id}.dump").write_bytes(archive)
        return backup_id

    valid = add_entry(archive=archive_content)
    add_entry(archive=archive_content, created_at="unknown")
    add_entry(archive=archive_content, database=None)
    missing = add_entry()
    add_entry(archive=b"partial archive")
    listed = await client.get("/api/v1/admin/backups", headers=admin)
    assert listed.status_code == 200, listed.text
    assert listed.json() == [{"id": str(valid), "created_at": "2026-12-26T16:00:00+00:00",
                              "size_bytes": len(archive_content)}]

    def unexpected_restore(*args, **kwargs):
        raise AssertionError("Corrupt archive reached a PostgreSQL restore operation")

    monkeypatch.setattr(backup, "_run", unexpected_restore)
    with monkeypatch.context() as scoped:
        # Only the operation under test should inherit the unsafe libpq setting.
        scoped.setattr(backup, "os", SimpleNamespace(name=os.name, environ={**os.environ, "PGHOSTADDR": "127.0.0.2"}))
        response = await client.post(f"/api/v1/admin/backups/{valid}/restore", headers=admin,
                                     json={"destination_database": "dhaba_restore_test"})
        assert response.status_code == 503, response.text
        assert "routing" in response.json()["detail"].lower()

    (backup_catalog_directory / f"{valid}.dump").write_bytes(b"x" * len(archive_content))
    for backup_id in (valid, missing):
        response = await client.post(f"/api/v1/admin/backups/{backup_id}/restore", headers=admin,
                                     json={"destination_database": "dhaba_restore_test"})
        assert response.status_code == 503, response.text
        assert "integrity" in response.json()["detail"].lower()
    async with setup_test_database() as db:
        targets = await db.scalars(select(AuditLog.target_id).where(AuditLog.action == "restore_failed"))
        assert set(targets) == {valid, missing}


async def test_authentication_expiry_account_limits_and_deactivation(client, restaurant, monkeypatch):
    credentials = await login(client, "customer")
    owner = auth(credentials["access_token"])
    other = auth((await login(client, "other"))["access_token"])
    admin = auth((await login(client, "admin"))["access_token"])
    expired = create_access_token({"sub": "customer"}, expires_delta=timedelta(minutes=-1))
    assert (await client.get("/auth/me", headers=auth(expired))).status_code == 401
    assert (await client.get("/auth/me", headers=auth(credentials["refresh_token"]))).status_code == 401
    monkeypatch.setattr(settings, "RATE_LIMIT_DEFAULT", "2/minute")
    for _ in range(2):
        assert (await client.get("/auth/me", headers=owner)).status_code == 200
    assert (await client.get("/auth/me", headers=owner)).status_code == 429
    assert (await client.get("/auth/me", headers=other)).status_code == 200
    path = f"/admin/customers/{credentials['user']['id']}/status"
    assert (await client.put(path, headers=admin, json={"is_active": False})).status_code == 200
    assert (await client.get("/auth/me", headers=owner)).status_code == 403
    assert (await client.post("/auth/refresh-token", json={"refresh_token": credentials["refresh_token"]})).status_code == 403


async def test_api_response_headers_protect_authentication_and_account_data(client, restaurant):
    signed_in = await client.post("/auth/login", json={"username": "customer", "password": "test-password"})
    assert signed_in.status_code == 200, signed_in.text
    customer = auth(signed_in.json()["access_token"])
    private = await client.get("/auth/me", headers=customer)
    denied = await client.get("/api/v1/admin/dashboard/stats", headers=customer)
    public = await client.get("/api/v1/menu/categories")
    assert private.status_code == 200 and denied.status_code == 403 and public.status_code == 200
    for response in (signed_in, private, denied, public):
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert response.headers["referrer-policy"] == "no-referrer"
    for response in (signed_in, private, denied):
        assert response.headers["cache-control"] == "no-store"
    assert "cache-control" not in public.headers


async def test_customer_is_denied_on_every_documented_admin_operation(client, restaurant):
    customer = auth((await login(client, "customer"))["access_token"])
    operations = [
        (method.upper(), route)
        for route, methods in app.openapi()["paths"].items()
        if route.startswith("/api/v1/admin/")
        for method in methods
        if method in {"get", "post", "put", "patch", "delete"}
    ]
    assert operations
    for method, route in operations:
        url = re.sub(r"\{[^}]+\}", str(uuid4()), route)
        response = await client.request(method, url, headers=customer, json={} if method != "GET" else None)
        assert response.status_code == 403, (method, route, response.text)


async def test_receipt_reconciliation_uses_shared_sensitive_write_limit(client, restaurant, monkeypatch):
    monkeypatch.setattr(settings, "RATE_LIMIT_SENSITIVE", "1/minute")
    admin = auth((await login(client, "admin"))["access_token"])
    payload = {"order_id": str(uuid4()), "amount_cents": 1200, "received_at": "2026-12-26T12:00:00Z"}
    first = await client.post("/api/v1/payments/reconcile", json=payload, headers=admin)
    assert first.status_code == 404, first.text
    second = await client.post(f"/payments/verify/{uuid4()}", headers=admin)
    assert second.status_code == 429, second.text
    assert (await client.get("/auth/me", headers=admin)).status_code == 200


async def test_admin_staff_and_delivery_updates(client, restaurant):
    customer = auth((await login(client, "customer"))["access_token"])
    admin = auth((await login(client, "admin"))["access_token"])
    staff_data = {"username": "newstaff", "email": "newstaff@example.com", "password": "test-password"}
    assert (await client.post("/api/v1/admin/staff", headers=customer, json=staff_data)).status_code == 403
    created = await client.post("/api/v1/admin/staff", headers=admin, json=staff_data)
    assert created.status_code == 201, created.text
    staff = auth((await login(client, "newstaff"))["access_token"])
    staff_id = created.json()["id"]
    assert (await client.get("/api/v1/kitchen/status", headers=staff)).status_code == 200
    assert (await client.delete(f"/api/v1/admin/staff/{staff_id}", headers=admin)).status_code == 200
    assert (await client.get("/api/v1/kitchen/status", headers=staff)).status_code == 403

    zone_payload = {"name": "Central", "max_distance_km": 4, "rate_per_km": 130, "min_fee_cents": 300}
    zones = "/api/v1/admin/delivery-zones"
    assert (await client.get(zones, headers=customer)).status_code == 403
    zone = await client.post(zones, headers=admin, json=zone_payload)
    assert zone.status_code == 201, zone.text
    assert (await client.put(f"{zones}/{zone.json()['id']}", headers=admin,
                             json={"min_fee_cents": 350})).status_code == 200
    quote = await client.post("/api/v1/delivery/fee", headers=customer,
                              json={"distance_km": 2, "is_delivery": True})
    assert quote.json()["fee_cents"] == 350


async def test_line_changes_leave_other_lines_and_tax_snapshot_intact(client, restaurant, setup_test_database):
    food, option, ingredient = restaurant
    owner = auth((await login(client, "customer"))["access_token"])
    request = cart(food, option, 1)
    request["items"].append({"food_id": str(food), "quantity": 1, "portion_size": "regular"})
    response = await client.post("/api/v1/orders", headers=owner, json=request)
    assert response.status_code == 201, response.text
    order = response.json()
    large_line = next(item for item in order["items"] if item["portion_size"] == "large")
    changed = await client.post(f"/api/v1/orders/{order['id']}/modify", headers=owner, json={
        "item_id": large_line["id"], "portion_size": "family", "customization_ids": [],
    })
    assert changed.status_code == 200, changed.text
    revised = changed.json()
    assert revised["subtotal_cents"] == 1000
    assert revised["tax_cents"] == 50
    assert {line["portion_size"] for line in revised["items"]} == {"regular", "family"}
    from tests.test_audit_regressions import stock
    assert await stock(setup_test_database, ingredient) == 70


async def test_admin_ingredient_crud_preserves_existing_recipe_units(client, restaurant):
    _, _, used_id = restaurant
    admin = auth((await login(client, "admin"))["access_token"])
    root = "/api/v1/admin/ingredients"
    item = await client.post(root, headers=admin, json={"name": "Oil", "unit": "g"})
    assert item.status_code == 201, item.text
    path = f"{root}/{item.json()['id']}"
    updated = await client.put(path, headers=admin, json={"name": "Cooking oil", "unit": "ml", "current_stock": 150})
    assert updated.status_code == 200, updated.text
    assert updated.json()["unit"] == "ml"
    assert (await client.put(path, headers=admin, json={"unit": "liters"})).status_code == 409
    assert (await client.put(f"{root}/{used_id}", headers=admin, json={"unit": "kg"})).status_code == 409
    assert (await client.put(path, headers=admin, json={"is_active": False})).json()["is_active"] is False
