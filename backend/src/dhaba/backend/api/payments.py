"""Cash payment API routes."""

from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import select

from dhaba.backend.api.deps import CurrentUser, CustomerUser, DbDep
from dhaba.backend.models.order import Order
from dhaba.backend.models.payment import Payment
from dhaba.backend.models.user import OPERATIONAL_ROLES, User
from dhaba.backend.schemas.payment import (
    CashReceiptDetails, CashReconciliation, PaymentCreate, PaymentResponse, StaffPaymentResponse,
    SandboxPaymentRequest, SandboxPaymentResponse,
)
from dhaba.backend.services.payment import PaymentService, SandboxPaymentProvider

router = APIRouter(prefix="/payments", tags=["payments"])


def require_cash_permission(user: User):
    if user.role != "admin" and not (user.role in OPERATIONAL_ROLES and user.can_verify_cash):
        raise HTTPException(status_code=403, detail="Cash verification permission is required")


@router.get("/pending", response_model=list[StaffPaymentResponse])
async def pending_cash(db: DbDep, user: CurrentUser, offset: int = Query(0, ge=0),
                       order_id: UUID | None = None, view: Literal["open", "receipts"] = "open"):
    require_cash_permission(user)
    query = select(Payment).join(Order).where(Payment.method != "sandbox")
    if view == "receipts":
        query = query.where(Payment.receipt_status.is_not(None)).order_by(Payment.received_at.desc(), Payment.id)
    else:
        query = query.where(Payment.status.in_(["pending", "verified"]),
                            ~Order.status.in_(["cancelled", "rejected"])).order_by(Payment.created_at, Payment.id)
    if order_id is not None:
        query = query.where(Payment.order_id == order_id)
    result = await db.scalars(query.offset(offset).limit(100))
    return result.all()


@router.post("", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
async def create_payment(payment_data: PaymentCreate, db: DbDep, customer: CustomerUser):
    try:
        return await PaymentService(db).create_payment(
            order_id=payment_data.order_id, method=payment_data.method,
            amount_cents=payment_data.amount_cents, customer_id=customer.id,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/verify/{payment_id}", response_model=StaffPaymentResponse)
async def verify_payment(payment_id: UUID, db: DbDep, user: CurrentUser, record_only: bool = False,
                         expected_amount_cents: int | None = Query(None, gt=0)):
    require_cash_permission(user)
    try:
        return await PaymentService(db).verify_payment(
            payment_id, verified_by=user.id, record_only=record_only, expected_amount_cents=expected_amount_cents,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/reconcile/{order_id}", response_model=CashReceiptDetails)
async def cash_receipt_details(order_id: UUID, db: DbDep, user: CurrentUser):
    require_cash_permission(user)
    result = await db.execute(
        select(Order.total_cents.label("order_total_cents"), Payment.amount_cents, Payment.status, Payment.receipt_status)
        .join(Payment, Payment.order_id == Order.id)
        .where(Order.id == order_id, Payment.method != "sandbox")
    )
    details = result.mappings().one_or_none()
    if details is None:
        raise HTTPException(status_code=404, detail="No cash payment was found for this order reference")
    return details


@router.post("/reconcile", response_model=StaffPaymentResponse)
async def reconcile_cash(data: CashReconciliation, db: DbDep, user: CurrentUser):
    require_cash_permission(user)
    try:
        return await PaymentService(db).reconcile_cash(data.order_id, data.amount_cents, data.received_at, user.id)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.get("/order/{order_id}", response_model=PaymentResponse)
async def get_payment_by_order(order_id: UUID, db: DbDep, user: CurrentUser):
    if user.role not in {"customer", "admin"}:
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return await PaymentService(db).get_payment_by_order(
        order_id, user.id if user.role == "customer" else None,
    )


@router.post("/sandbox/{order_id}", response_model=SandboxPaymentResponse)
async def sandbox_payment(order_id: UUID, data: SandboxPaymentRequest, db: DbDep, customer: CustomerUser):
    """Record a sandbox-only outcome using the server's saved order amount."""
    return await PaymentService(db).process_sandbox(
        order_id, customer.id, data.request_key, data.outcome, SandboxPaymentProvider(),
    )
