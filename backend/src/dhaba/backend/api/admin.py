"""Admin API routes."""

from datetime import date, datetime, timedelta, timezone
from typing import Literal
from uuid import UUID
from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import Response
from anyio import to_thread
from pydantic import BaseModel
from sqlalchemy import String, cast, func, or_, select

from dhaba.backend.api.deps import DbDep, AdminUser
from dhaba.backend.services.admin import AdminService
from dhaba.backend.schemas.auth import UserResponse
from dhaba.backend.models.audit_log import AuditLog
from dhaba.backend.models.user import OPERATIONAL_ROLES, User
from dhaba.backend.repositories.order import OrderRepository
from dhaba.backend.schemas.order import OrderResponse, OrderStatusUpdate
from dhaba.backend.services.kitchen import KitchenService
from dhaba.backend.services.order import OrderService
from dhaba.backend.services.report_export import to_excel, to_pdf
from sqlalchemy.exc import IntegrityError
from dhaba.backend.schemas.admin import (
    DashboardStats,
    StaffCreate,
    TaxConfig,
    TaxResponse,
    ReportResponse,
)

router = APIRouter(prefix="/admin", tags=["admin"])


class CashPermission(BaseModel):
    can_verify_cash: bool


class CatalogPermission(BaseModel):
    can_manage_menu: bool


class AccountStatus(BaseModel):
    is_active: bool


@router.get("/customers", response_model=list[UserResponse])
async def list_customers(db: DbDep, admin: AdminUser, offset: int = Query(0, ge=0)):
    return (await db.scalars(select(User).where(User.role == "customer")
                             .order_by(User.username).offset(offset).limit(100))).all()


@router.put("/customers/{customer_id}/status", response_model=UserResponse)
async def update_customer_status(customer_id: UUID, data: AccountStatus, db: DbDep, admin: AdminUser):
    customer = await db.scalar(select(User).where(User.id == customer_id, User.role == "customer").with_for_update())
    if customer is None:
        raise HTTPException(status_code=404, detail="Customer not found")
    if customer.is_active != data.is_active:
        customer.is_active = data.is_active
        db.add(AuditLog(user_id=admin.id, target_id=customer.id, target_table="users",
                        action="customer_status_changed", details=data.model_dump()))
        await db.flush()
    return customer


@router.get("/audit")
async def audit_history(
    db: DbDep,
    admin: AdminUser,
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    q: str = Query("", max_length=100),
    target: str = Query("", max_length=50),
):
    query = select(AuditLog, User.username).outerjoin(User, User.id == AuditLog.user_id)
    if target:
        query = query.where(AuditLog.target_table == target)
    keyword = " ".join(q.lower().split())
    if keyword:
        matches = [
            func.replace(func.lower(AuditLog.action), "_", " ").contains(
                keyword.replace("_", " "), autoescape=True
            ),
            func.lower(User.username).contains(keyword, autoescape=True),
        ]
        reference = keyword.removeprefix("#").replace("-", "")
        if reference and all(character in "0123456789abcdef" for character in reference):
            matches.extend(
                func.replace(cast(column, String), "-", "").contains(reference, autoescape=True)
                for column in (AuditLog.user_id, AuditLog.target_id)
            )
        query = query.where(or_(*matches))
    logs = await db.execute(
        query.order_by(AuditLog.created_at.desc(), AuditLog.id).offset(offset).limit(limit)
    )
    return [
        {
            "id": log.id,
            "user_id": log.user_id,
            "actor_username": username,
            "action": log.action,
            "target_table": log.target_table,
            "target_id": log.target_id,
            "created_at": log.created_at.astimezone(timezone.utc) if log.created_at.tzinfo
            else log.created_at.replace(tzinfo=timezone.utc),
            "details": log.details,
        }
        for log, username in logs
    ]


@router.get("/orders", response_model=list[OrderResponse])
async def list_orders(db: DbDep, admin: AdminUser, status: str | None = None, user_id: UUID | None = None,
                      stage: Literal["active", "completed", "cancelled"] | None = None,
                      skip: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=100)):
    statuses = {
        "active": ("placed", "confirmed", "waiting", "preparing", "cooked", "ready", "out_for_delivery"),
        "completed": ("delivered", "picked_up"),
        "cancelled": ("cancelled", "rejected"),
    }
    return await OrderRepository(db).get_all(status=status, user_id=user_id, skip=skip, limit=limit,
                                             statuses=statuses.get(stage) if stage else None)


@router.put("/orders/{order_id}/status", response_model=OrderResponse)
async def update_order_status(order_id: UUID, data: OrderStatusUpdate, db: DbDep, admin: AdminUser):
    try:
        if data.status in {"cancelled", "rejected"}:
            order = await OrderService(db).cancel_order(order_id, None, outcome=data.status, staff_id=admin.id)
        elif data.status == "preparing":
            order = await KitchenService(db).start_preparing(order_id, admin.id)
        else:
            order = await KitchenService(db).update_order_status(order_id, data.status, admin.id, allow_fulfillment=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return order


@router.get("/dashboard/stats", response_model=DashboardStats)
async def get_dashboard_stats(db: DbDep, admin: AdminUser):
    """Get key statistics for admin dashboard."""
    service = AdminService(db)
    return await service.get_dashboard_stats()


@router.post("/staff", status_code=status.HTTP_201_CREATED)
async def create_staff(staff_data: StaffCreate, db: DbDep, admin: AdminUser):
    """Create a new staff account (admin only)."""
    service = AdminService(db)
    try:
        staff = await service.create_staff(**staff_data.model_dump())
    except IntegrityError as exc:
        raise HTTPException(status_code=409, detail="Username or email already registered") from exc
    db.add(AuditLog(user_id=admin.id, action="staff_created", target_table="users", target_id=staff.id))
    return {"id": str(staff.id), "username": staff.username, "role": staff.role}


@router.get("/staff", response_model=list[UserResponse])
async def get_staff(db: DbDep, admin: AdminUser):
    """Get all staff accounts."""
    service = AdminService(db)
    return await service.get_staff()


@router.delete("/staff/{staff_id}")
async def deactivate_staff(staff_id: UUID, db: DbDep, admin: AdminUser):
    """Deactivate a staff account (admin only)."""
    service = AdminService(db)
    staff = await service.set_staff_status(staff_id, False)
    if not staff:
        raise HTTPException(status_code=404, detail="Staff member not found")
    db.add(AuditLog(user_id=admin.id, action="staff_deactivated", target_table="users", target_id=staff.id))
    return {"status": "deactivated"}


@router.put("/staff/{staff_id}/status", response_model=UserResponse)
async def update_staff_status(staff_id: UUID, data: AccountStatus, db: DbDep, admin: AdminUser):
    staff = await AdminService(db).set_staff_status(staff_id, data.is_active)
    if staff is None:
        raise HTTPException(status_code=404, detail="Staff member not found")
    db.add(AuditLog(user_id=admin.id, action="staff_status_changed", target_table="users",
                    target_id=staff.id, details=data.model_dump()))
    return staff


@router.put("/staff/{staff_id}/cash-permission", response_model=UserResponse)
async def update_cash_permission(staff_id: UUID, data: CashPermission, db: DbDep, admin: AdminUser):
    staff = await db.scalar(select(User).where(User.id == staff_id, User.role.in_(OPERATIONAL_ROLES)).with_for_update())
    if staff is None:
        raise HTTPException(status_code=404, detail="Staff member not found")
    if staff.can_verify_cash != data.can_verify_cash:
        staff.can_verify_cash = data.can_verify_cash
        db.add(AuditLog(user_id=admin.id, target_id=staff.id, target_table="users",
                        action="staff_cash_permission_changed", details=data.model_dump()))
        await db.flush()
    return staff


@router.put("/staff/{staff_id}/catalog-permission", response_model=UserResponse)
async def update_catalog_permission(staff_id: UUID, data: CatalogPermission, db: DbDep, admin: AdminUser):
    staff = await db.scalar(select(User).where(User.id == staff_id, User.role.in_(OPERATIONAL_ROLES)).with_for_update())
    if staff is None:
        raise HTTPException(status_code=404, detail="Staff member not found")
    if staff.can_manage_menu != data.can_manage_menu:
        staff.can_manage_menu = data.can_manage_menu
        db.add(AuditLog(user_id=admin.id, target_id=staff.id, target_table="users",
                        action="staff_catalog_permission_changed", details=data.model_dump()))
        await db.flush()
    return staff


@router.get("/taxes", response_model=TaxResponse)
async def get_tax_config(db: DbDep, admin: AdminUser):
    """Get current tax configuration."""
    service = AdminService(db)
    return await service.get_tax_config()


@router.put("/taxes", response_model=TaxResponse)
async def update_tax_config(tax_data: TaxConfig, db: DbDep, admin: AdminUser):
    """Update tax percentage (admin only)."""
    service = AdminService(db)
    result = await service.update_tax_config(tax_data.tax_percentage)
    db.add(AuditLog(user_id=admin.id, target_id=UUID(int=1), target_table="tax_configuration",
                    action="tax_rate_changed", details=result))
    return result


@router.get("/reports", response_model=ReportResponse, responses={200: {"content": {
    "application/pdf": {}, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": {},
}}})
async def generate_report(
    db: DbDep,
    admin: AdminUser,
    format: str = "json",
    date_from: date | None = None,
    date_to: date | None = None,
):
    """Generate reports (JSON mandatory, PDF/Excel optional)."""
    if format not in {"json", "pdf", "excel"} or (date_from and date_to and date_to < date_from):
        raise HTTPException(status_code=400, detail="Invalid report format or date range")
    report = await AdminService(db).generate_report(date_from=date_from, date_to=date_to)
    if format == "json":
        return report
    if format == "pdf":
        document = await to_thread.run_sync(to_pdf, report)
        filename, content_type = "sales-report.pdf", "application/pdf"
    else:
        document = await to_thread.run_sync(to_excel, report)
        filename, content_type = "sales-report.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    return Response(document, media_type=content_type, headers={"Content-Disposition": f'attachment; filename="{filename}"'})


@router.get("/analytics", response_model=ReportResponse)
async def analytics(db: DbDep, admin: AdminUser, period: Literal["day", "week", "month", "year"] = "week"):
    days = {"day": 1, "week": 7, "month": 30, "year": 365}[period]
    today = datetime.now(timezone.utc).date()
    return await AdminService(db).generate_report(date_from=today - timedelta(days=days - 1), date_to=today)
