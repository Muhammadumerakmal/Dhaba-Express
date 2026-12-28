"""Admin service - dashboard stats, staff management, tax, reports."""

from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal, ROUND_HALF_UP
from uuid import UUID
from anyio import to_thread
from sqlalchemy import select, func

from dhaba.backend.core.security import hash_password
from dhaba.backend.models.audit_log import AuditLog
from dhaba.backend.models.order import Order
from dhaba.backend.models.ingredient import Ingredient
from dhaba.backend.models.user import OPERATIONAL_ROLES, User
from dhaba.backend.models.order_item import OrderItem
from dhaba.backend.models.payment import Payment
from dhaba.backend.models.tax_configuration import TaxConfiguration


def sales_periods(daily: list[dict], period: str) -> list[dict]:
    totals = {}
    for row in daily:
        day = date.fromisoformat(row["date"])
        start = day.replace(day=1) if period == "month" else day - timedelta(days=day.weekday())
        bucket = totals.setdefault(start, {"date": start.isoformat(), "orders": 0, "revenue_cents": 0})
        bucket["orders"] += row["orders"]
        bucket["revenue_cents"] += row["revenue_cents"]
    return list(totals.values())


class AdminService:
    """Admin dashboard and management service."""

    def __init__(self, db):
        self.db = db

    async def get_dashboard_stats(self):
        """Get key statistics for admin dashboard."""
        # Total orders
        result = await self.db.execute(select(func.count(Order.id)))
        total_orders = result.scalar() or 0

        # Orders by status
        result = await self.db.execute(
            select(Order.status, func.count(Order.id))
            .group_by(Order.status)
        )
        orders_by_status = {row[0]: row[1] for row in result.all()}

        # Revenue (delivered + picked_up only)
        result = await self.db.execute(
            select(func.coalesce(func.sum(Order.total_cents), 0), func.count(Order.id))
            .where(Order.status.in_(["delivered", "picked_up"]), ~Order.payment.has(Payment.method == "sandbox"))
        )
        total_revenue, completed = result.one()

        # Average order value
        avg_value = total_revenue // completed if completed else 0

        # Low stock ingredients
        result = await self.db.execute(
            select(func.count(Ingredient.id))
            .where(Ingredient.is_active, Ingredient.current_stock <= Ingredient.minimum_stock)
        )
        low_stock = result.scalar() or 0

        return {
            "total_orders": total_orders,
            "orders_by_status": orders_by_status,
            "total_revenue_cents": total_revenue,
            "average_order_value_cents": avg_value,
            "low_stock_ingredients": low_stock,
        }

    async def create_staff(self, username: str, email: str, password: str, role: str = "kitchen_staff"):
        """Create a new staff account (admin only)."""
        user = User(
            username=username,
            email=email,
            password_hash=await to_thread.run_sync(hash_password, password),
            role=role,
            is_active=True,
        )
        self.db.add(user)
        await self.db.flush()
        await self.db.refresh(user)
        return user

    async def get_staff(self):
        """Get all staff accounts."""
        result = await self.db.execute(
            select(User).where(User.role.in_(OPERATIONAL_ROLES)).order_by(User.username, User.id)
        )
        return list(result.scalars().all())

    async def set_staff_status(self, staff_id: UUID, active: bool):
        result = await self.db.execute(
            select(User).where(User.id == staff_id, User.role.in_(OPERATIONAL_ROLES)).with_for_update()
        )
        user = result.scalar_one_or_none()
        if user:
            user.is_active = active
            await self.db.flush()
            await self.db.refresh(user)
        return user

    async def get_tax_basis_points(self):
        tax = await self.db.get(TaxConfiguration, 1)
        return tax.basis_points if tax else 500

    async def get_tax_config(self):
        """Get current tax configuration."""
        return {"tax_percentage": await self.get_tax_basis_points() / 100, "is_active": True}

    async def update_tax_config(self, percentage: float):
        """Update tax percentage."""
        basis_points = int((Decimal(str(percentage)) * 100).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
        tax = await self.db.get(TaxConfiguration, 1, with_for_update=True)
        if tax is None:
            tax = TaxConfiguration(id=1)
            self.db.add(tax)
        tax.basis_points = basis_points
        await self.db.flush()
        return {"tax_percentage": basis_points / 100, "is_active": True}

    async def generate_report(self, date_from: date | None = None, date_to: date | None = None):
        """Build the shared report dataset for JSON and downloadable formats."""
        def within_period(column):
            clauses = []
            if date_from:
                clauses.append(column >= datetime.combine(date_from, time.min, timezone.utc))
            if date_to and date_to < date.max:
                clauses.append(column < datetime.combine(date_to + timedelta(days=1), time.min, timezone.utc))
            return clauses

        period = within_period(Order.created_at)
        completed = Order.status.in_(["delivered", "picked_up"]) & ~Order.payment.has(Payment.method == "sandbox")
        result = await self.db.execute(select(func.count(Order.id)).where(completed, *period))
        total_orders = result.scalar() or 0

        result = await self.db.execute(
            select(func.sum(Order.total_cents))
            .where(completed, *period)
        )
        total_revenue = result.scalar() or 0

        # Best selling items
        result = await self.db.execute(
            select(OrderItem.food_id, func.sum(OrderItem.quantity))
            .join(Order, Order.id == OrderItem.order_id)
            .where(completed, *period)
            .group_by(OrderItem.food_id)
            .order_by(func.sum(OrderItem.quantity).desc(), OrderItem.food_id)
            .limit(5)
        )
        best_sellers = [{"food_id": str(r[0]), "count": r[1]} for r in result.all()]
        payments = await self.db.execute(
            select(Payment.method, Payment.status, func.count(Payment.id), func.sum(Payment.amount_cents))
            .join(Order, Order.id == Payment.order_id).where(*period)
            .group_by(Payment.method, Payment.status)
        )
        reservations = await self.db.scalars(select(Order.ingredient_reservation).where(completed, *period))
        consumption: dict[str, int] = {}
        for reservation in reservations:
            for ingredient, quantity in (reservation or {}).items():
                consumption[ingredient] = consumption.get(ingredient, 0) + quantity

        created = Order.created_at
        if self.db.get_bind().dialect.name == "postgresql":
            created = func.timezone("UTC", created)
        day = func.date(created)
        trends = await self.db.execute(
            select(day, func.count(Order.id), func.sum(Order.total_cents))
            .where(completed, *period).group_by(day).order_by(day)
        )
        daily = [{"date": str(day), "orders": count, "revenue_cents": total} for day, count, total in trends]
        inventory = await self.db.scalars(select(Ingredient).where(Ingredient.is_active).order_by(Ingredient.name))
        statuses = await self.db.execute(select(Order.status, func.count(Order.id)).where(*period).group_by(Order.status))
        activity = await self.db.execute(
            select(User.username, AuditLog.action, func.count(AuditLog.id))
            .join(User, AuditLog.user_id == User.id)
            .where(User.role.in_((*OPERATIONAL_ROLES, "admin")), *within_period(AuditLog.created_at))
            .group_by(User.username, AuditLog.action).order_by(User.username, AuditLog.action)
        )

        report = {
            "period_start": date_from.isoformat() if date_from else None,
            "period_end": date_to.isoformat() if date_to else None,
            "total_orders": total_orders,
            "total_revenue_cents": total_revenue,
            "best_selling_items": best_sellers,
            "ingredient_consumption": [{"ingredient_id": key, "quantity": qty} for key, qty in sorted(consumption.items())],
            "payment_reports": [
                {"method": method, "status": status, "count": count, "total_cents": cents}
                for method, status, count, cents in payments
            ],
            "sales_trend": daily,
            "weekly_sales": sales_periods(daily, "week"),
            "monthly_sales": sales_periods(daily, "month"),
            "orders_by_status": dict(statuses.all()),
            "staff_activity": [{"username": username, "action": action, "count": count} for username, action, count in activity],
            "inventory_status": [
                {"id": str(item.id), "name": item.name, "unit": item.unit,
                 "current_stock": item.current_stock, "minimum_stock": item.minimum_stock,
                 "is_low_stock": item.is_low_stock}
                for item in inventory
            ],
            "format": "json",
        }
        return report
