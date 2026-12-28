"""Database-backed acceptance for separate kitchen and service workspaces."""

from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import select

from dhaba.backend.models import AuditLog, OperationalTask, Order, Payment
from dhaba.backend.services.delivery import DeliveryService
from tests.test_audit_regressions import auth, cart, login, restaurant


async def provision_staff(client, admin, username):
    created = await client.post("/admin/staff", headers=admin, json={
        "username": username, "email": f"{username}@example.com", "password": "test-password", "role": "staff",
    })
    assert created.status_code == 201, created.text
    assert created.json()["role"] == "staff"
    account = await login(client, username)
    return account["user"]["id"], auth(account["access_token"])


async def test_portal_login_and_dashboard_permissions(client, restaurant):
    admin = auth((await login(client, "admin"))["access_token"])
    await provision_staff(client, admin, "dispatch")
    routes = {
        "admin": ["/admin/dashboard/stats", "/admin/orders", "/admin/menu/categories", "/admin/menu/foods",
                  "/admin/ingredients", "/admin/recipes", "/admin/staff", "/admin/customers", "/admin/tasks",
                  "/admin/reviews", "/admin/reports", "/admin/taxes", "/admin/delivery-zones", "/admin/audit"],
        "staff": ["/staff/tasks", "/staff/tasks?history=true"],
        "kitchen_staff": ["/kitchen/board", "/kitchen/queue", "/kitchen/active", "/kitchen/status"],
    }
    for username, role in [("admin", "admin"), ("kitchen", "kitchen_staff"), ("customer", "customer"), ("dispatch", "staff")]:
        response = await client.post("/auth/login", json={"username": username, "password": "test-password", "role": role})
        assert response.status_code == 200, response.text
        headers = auth(response.json()["access_token"])
        rejected = await client.post("/auth/login", json={
            "username": username, "password": "test-password", "role": "staff" if role == "admin" else "admin",
        })
        assert rejected.status_code == 403
        assert "access_token" not in rejected.json()
        for owner, paths in routes.items():
            for path in paths:
                result = await client.get(path, headers=headers)
                assert result.status_code == (200 if role == owner else 403), (path, role, result.text)
        assert (await client.get("/support/tickets", headers=headers)).status_code == (200 if role in {"admin", "customer"} else 403)
        assert (await client.get("/payments/pending", headers=headers)).status_code == (200 if role == "admin" else 403)

    for path in ["/admin/dashboard/stats", "/kitchen/board", "/staff/tasks", "/payments/pending"]:
        assert (await client.get(path)).status_code == 401


async def test_admin_creates_and_reloads_catalog_and_stock(client, restaurant):
    admin = auth((await login(client, "admin"))["access_token"])
    category = await client.post("/admin/menu/categories", headers=admin, json={"name": "Sides"})
    assert category.status_code == 201, category.text
    assert category.json()["foods"] == []
    dish = await client.post("/admin/menu/foods", headers=admin, json={
        "category_id": category.json()["id"], "name": "Rice", "price": 1000, "cook_seconds": 60,
    })
    assert dish.status_code == 201, dish.text
    dish_id = dish.json()["id"]
    extra = await client.post(f"/admin/menu/foods/{dish_id}/customizations", headers=admin,
                              json={"name": "Chili", "price_delta": 100})
    assert extra.status_code == 201, extra.text
    updated = await client.put(f"/admin/menu/foods/{dish_id}", headers=admin, json={"price": 1100})
    assert updated.status_code == 200, updated.text
    stored = (await client.get(f"/menu/foods/{dish_id}")).json()
    assert stored["name"] == "Rice" and stored["price"] == 1100
    assert stored["customizations"][0]["id"] == extra.json()["id"]

    ingredient = await client.post("/admin/ingredients", headers=admin, json={
        "name": "Dry rice", "unit": "g", "current_stock": 200, "minimum_stock": 50,
    })
    assert ingredient.status_code == 201, ingredient.text
    ingredient_id = ingredient.json()["id"]
    stock = await client.put(f"/admin/ingredients/{ingredient_id}", headers=admin, json={"current_stock": 80})
    assert stock.status_code == 200 and stock.json()["current_stock"] == 80
    recipe = await client.put(f"/admin/recipes/{dish_id}", headers=admin, json={"recipes": [{
        "ingredient_id": ingredient_id, "base_quantity": 40, "adjust_per_portion": 10, "adjust_per_customization": 5,
    }]})
    assert recipe.status_code == 200, recipe.text
    assert (await client.get(f"/admin/recipes/{dish_id}", headers=admin)).json()[0]["base_quantity"] == 40


async def test_assign_pickup_preserve_fulfillment_authority_and_record_cash(client, restaurant, setup_test_database):
    food, option, _ = restaurant
    admin = auth((await login(client, "admin"))["access_token"])
    kitchen = auth((await login(client, "kitchen"))["access_token"])
    customer = auth((await login(client, "customer"))["access_token"])
    staff_id, staff = await provision_staff(client, admin, "counter")
    second_id, second = await provision_staff(client, admin, "runner")
    placed = await client.post("/orders", headers=customer, json=cart(food, option, 1, method="pickup"))
    assert placed.status_code == 201, placed.text
    order = placed.json()
    order_id = order["id"]
    payload = {"order_id": order_id, "assignee_id": staff_id}
    assert (await client.post("/admin/tasks", headers=admin, json=payload)).status_code == 409

    board = (await client.get("/kitchen/board", headers=kitchen)).json()
    assert [queued["id"] for queued in board["waiting"]] == [order_id]
    assert board["waiting"][0]["order_items"][0]["customization_names"]
    assert board["status"]["slots_available"] == 2
    assert (await client.post(f"/kitchen/orders/{order_id}/start", headers=staff)).status_code == 403
    assert (await client.post(f"/kitchen/orders/{order_id}/start", headers=kitchen)).status_code == 200
    snapshot = (await client.get("/kitchen/board", headers=kitchen)).json()
    active = snapshot["active"][0]
    assert active["status"] == "preparing" and active["estimated_ready_at"]
    assert datetime.fromisoformat(active["estimated_ready_at"]).utcoffset() is not None
    assert (await client.get("/kitchen/board", headers=kitchen)).json()["active"][0] == active
    for state in ("cooked", "ready"):
        result = await client.post(f"/kitchen/orders/{order_id}/update-status", headers=kitchen, json={"status": state})
        assert result.status_code == 200, result.text
    recovered = (await client.get("/kitchen/board", headers=kitchen)).json()
    assert recovered["active"] == [] and recovered["ready"][0]["id"] == order_id
    assert recovered["ready"][0]["estimated_ready_at"] is None

    result = await client.post("/admin/tasks", headers=admin, json=payload)
    assert result.status_code == 200, result.text
    task = result.json()
    assert task["kind"] == "pickup_handoff" and task["actionable"]
    assert (await client.post("/admin/tasks", headers=admin, json=payload)).json()["id"] == task["id"]
    detail = f"/staff/tasks/{task['id']}"
    assert (await client.get(detail, headers=second)).status_code == 404
    assert (await client.get(detail, headers=kitchen)).status_code == 403
    assert (await client.put(f"{detail}/status", headers=staff, json={"status": "completed"})).status_code == 409
    assert (await client.put(f"{detail}/status", headers=staff, json={"status": "in_progress"})).status_code == 200

    assert (await client.post("/admin/tasks", headers=admin, json={**payload, "assignee_id": second_id})).status_code == 200
    assert (await client.get(detail, headers=staff)).status_code == 404
    assert (await client.get(detail, headers=second)).json()["status"] == "assigned"
    assert [row["id"] for row in (await client.get("/staff/tasks", headers=second)).json()] == [task["id"]]
    for state in ("in_progress", "completed", "completed"):
        result = await client.put(f"{detail}/status", headers=second, json={"status": state})
        assert result.status_code == 200, result.text
    assert (await client.get("/staff/tasks", headers=second)).json() == []
    assert (await client.get("/staff/tasks?history=true", headers=second)).json()[0]["status"] == "completed"

    handoff = f"/admin/orders/{order_id}/status"
    assert (await client.put(handoff, headers=second, json={"status": "picked_up"})).status_code == 403
    assert (await client.get(f"/orders/{order_id}", headers=customer)).json()["status"] == "ready"
    assert (await client.put(handoff, headers=admin, json={"status": "picked_up"})).status_code == 200
    completed = (await client.get("/admin/orders?stage=completed&limit=1", headers=admin)).json()
    assert [row["id"] for row in completed] == [order_id]

    receipt = {"order_id": order_id, "amount_cents": order["total_cents"], "received_at": datetime.now(timezone.utc).isoformat()}
    details_path = f"/payments/reconcile/{order_id}"
    assert (await client.get(details_path, headers=customer)).status_code == 403
    assert (await client.get(details_path, headers=second)).status_code == 403
    assert (await client.post("/payments/reconcile", headers=second, json=receipt)).status_code == 403
    assert (await client.put(f"/admin/staff/{second_id}/cash-permission", headers=admin, json={"can_verify_cash": True})).status_code == 200
    pending = (await client.get(f"/payments/pending?order_id={order_id}", headers=second)).json()
    assert len(pending) == 1
    details = await client.get(details_path, headers=second)
    assert details.status_code == 200
    assert details.json() == {"order_total_cents": order["total_cents"], "amount_cents": order["total_cents"],
                              "status": "pending", "receipt_status": None}
    stale = await client.post(f"/payments/verify/{pending[0]['id']}", headers=second,
                              params={"expected_amount_cents": order["total_cents"] + 1})
    assert stale.status_code == 409
    wrong_amount = await client.post("/payments/reconcile", headers=second,
                                     json={**receipt, "amount_cents": order["total_cents"] + 1})
    assert wrong_amount.status_code == 400
    assert f"PKR {order['total_cents'] / 100:,.2f}" in wrong_amount.json()["detail"]
    assert (await client.get(f"/payments/pending?order_id={uuid4()}", headers=second)).json() == []
    recorded = await client.post("/payments/reconcile", headers=second, json=receipt)
    assert recorded.status_code == 200, recorded.text
    assert (await client.get(f"/payments/pending?view=receipts&order_id={order_id}", headers=second)).json() == [recorded.json()]
    assert (await client.put(f"/admin/staff/{second_id}/status", headers=admin, json={"is_active": False})).status_code == 200
    assert (await client.get("/staff/tasks", headers=second)).status_code == 403
    assert (await client.put(f"/admin/staff/{second_id}/status", headers=admin, json={"is_active": True})).status_code == 200
    assert (await client.get("/staff/tasks?history=true", headers=second)).status_code == 200

    async with setup_test_database() as db:
        assert (await db.scalar(select(Order))).status == "picked_up"
        assert str((await db.scalar(select(Payment))).receipt_recorded_by) == second_id
        assert (await db.scalar(select(OperationalTask))).status == "completed"
        actions = await db.scalars(select(AuditLog.action).where(AuditLog.target_table == "operational_tasks"))
        assert sorted(actions) == ["task_assigned", "task_assigned", "task_status_updated", "task_status_updated", "task_status_updated"]


async def test_dispatch_and_delivery_tasks_follow_the_committed_order(client, restaurant, monkeypatch):
    food, option, _ = restaurant

    async def quote_address(_service, _address):
        return {"fee_cents": 500, "distance_km": 4}

    monkeypatch.setattr(DeliveryService, "quote_address", quote_address)
    admin = auth((await login(client, "admin"))["access_token"])
    kitchen = auth((await login(client, "kitchen"))["access_token"])
    customer = auth((await login(client, "customer"))["access_token"])
    staff_id, staff = await provision_staff(client, admin, "delivery_desk")
    placed = await client.post("/orders", headers=customer, json={
        **cart(food, option, 1, method="cod", fulfillment="delivery"), "delivery_address": "Test address",
    })
    assert placed.status_code == 201, placed.text
    order_id = placed.json()["id"]
    kitchen_order = f"/kitchen/orders/{order_id}"
    assert (await client.post(f"{kitchen_order}/start", headers=kitchen)).status_code == 200
    for status in ("cooked", "ready"):
        assert (await client.post(f"{kitchen_order}/update-status", headers=kitchen, json={"status": status})).status_code == 200
    assignment = {"order_id": order_id, "assignee_id": staff_id}
    response = await client.post("/admin/tasks", headers=admin, json=assignment)
    assert response.status_code == 200, response.text
    dispatch = response.json()
    assert dispatch["kind"] == "dispatch" and dispatch["order"]["delivery_address"] == "Test address"
    order_status = f"/admin/orders/{order_id}/status"
    assert (await client.put(order_status, headers=staff, json={"status": "out_for_delivery"})).status_code == 403
    assert (await client.put(order_status, headers=admin, json={"status": "out_for_delivery"})).status_code == 200

    task_status = f"/staff/tasks/{dispatch['id']}/status"
    assert (await client.put(task_status, headers=staff, json={"status": "in_progress"})).status_code == 409
    history = (await client.get("/staff/tasks?history=true", headers=staff)).json()
    assert len(history) == 1 and history[0]["id"] == dispatch["id"] and not history[0]["actionable"]
    response = await client.post("/admin/tasks", headers=admin, json=assignment)
    assert response.status_code == 200, response.text
    confirmation = response.json()
    assert confirmation["kind"] == "delivery_confirmation" and confirmation["id"] != dispatch["id"]
    task_status = f"/staff/tasks/{confirmation['id']}/status"
    for status in ("in_progress", "completed"):
        assert (await client.put(task_status, headers=staff, json={"status": status})).status_code == 200
    assert (await client.get(f"/orders/{order_id}", headers=customer)).json()["status"] == "out_for_delivery"
    assert (await client.put(order_status, headers=admin, json={"status": "delivered"})).status_code == 200
