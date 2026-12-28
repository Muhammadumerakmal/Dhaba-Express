"""Cash payment records and verification."""

from datetime import datetime, timezone
from typing import Literal, Protocol
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from dhaba.backend.models.audit_log import AuditLog
from dhaba.backend.core.config import settings
from dhaba.backend.models.payment import Payment, SandboxPaymentAttempt
from dhaba.backend.models.notification import Notification
from dhaba.backend.repositories.payment import PaymentRepository
from dhaba.backend.services.order import OrderService


class PaymentProvider(Protocol):
    def verify(self, outcome: Literal["succeed", "fail"]) -> Literal["paid", "failed"]: ...


class SandboxPaymentProvider:
    """Deterministic exercise provider for isolated environments."""

    def verify(self, outcome: Literal["succeed", "fail"]) -> Literal["paid", "failed"]:
        return "paid" if outcome == "succeed" else "failed"


class PaymentService:
    def __init__(self, db: AsyncSession):
        self.db = db
        self.payment_repo = PaymentRepository(db)

    async def process_sandbox(self, order_id: UUID, customer_id: UUID, request_key: UUID,
                              outcome: Literal["succeed", "fail"], provider: PaymentProvider):
        if not settings.sandbox_payments:
            raise HTTPException(status_code=404, detail="Sandbox payments are unavailable")
        order = await OrderService(self.db).get_order(order_id, customer_id, lock=True)
        payment = order.payment
        if payment is None or payment.method != "sandbox":
            raise HTTPException(status_code=404, detail="Sandbox payment not found")
        previous = await self.db.scalar(select(SandboxPaymentAttempt).where(
            SandboxPaymentAttempt.payment_id == payment.id, SandboxPaymentAttempt.request_key == request_key,
        ))
        status = provider.verify(outcome)
        if previous is not None:
            if previous.status != status:
                raise HTTPException(status_code=409, detail="This payment key was used for a different outcome")
            return previous
        if order.status != "waiting" or payment.status == "paid" or payment.amount_cents != order.total_cents:
            raise HTTPException(status_code=409, detail="The order cannot accept another payment")
        payment.status = status
        if status == "paid":
            payment.verified_at = datetime.now(timezone.utc)
        attempt = SandboxPaymentAttempt(payment_id=payment.id, request_key=request_key,
                                        status=status, amount_cents=payment.amount_cents)
        self.db.add(attempt)
        self.db.add(AuditLog(user_id=customer_id, target_id=payment.id, target_table="payments",
                             action=f"sandbox_payment_{status}", details={"order_id": str(order.id)}))
        await self.db.flush()
        return attempt

    async def create_payment(self, order_id: UUID, method: str, amount_cents: int, customer_id: UUID):
        order = await OrderService(self.db).get_order(order_id, customer_id, lock=True)
        if order.status in {"cancelled", "rejected"} or amount_cents != order.total_cents:
            raise ValueError("Payment must match an active order total")
        expected = "pickup" if order.pickup_delivery == "pickup" else "cod"
        if method not in {expected, "advance_deposit"}:
            raise ValueError("Cash payment method does not match fulfillment")
        if order.payment:
            raise ValueError("Payment already exists for this order")
        return await self.payment_repo.create(Payment(
            order_id=order_id, method=method, amount_cents=order.total_cents, status="pending",
        ))

    async def verify_payment(self, payment_id: UUID, verified_by: UUID, *, record_only=False,
                             expected_amount_cents: int | None = None):
        payment = await self.payment_repo.get_by_id(payment_id)
        if payment is None:
            raise HTTPException(status_code=404, detail="Payment not found")
        order = await OrderService(self.db).get_order(payment.order_id, lock=True)
        # The order lock serializes cash verification, modification and cancellation.
        payment = order.payment
        if payment is None or payment.id != payment_id:
            raise HTTPException(status_code=404, detail="Payment not found")
        if payment.method == "sandbox":
            raise HTTPException(status_code=409, detail="Sandbox payments cannot be recorded as cash")
        if expected_amount_cents is not None and expected_amount_cents != payment.amount_cents:
            raise HTTPException(status_code=409, detail="The cash amount changed. Reload the order and confirm the current amount.")
        if payment.status == "paid" or (record_only and payment.status == "verified"):
            return payment
        if order.status in {"cancelled", "rejected"}:
            raise ValueError("Cannot receive cash for a cancelled or rejected order")
        if payment.amount_cents != order.total_cents:
            raise ValueError("Payment and order totals differ. Reconcile them before recording cash.")
        if payment.status == "verified":
            if payment.receipt_status is None:
                raise HTTPException(status_code=409, detail="Reconcile the original cash receipt before closing the payment")
            payment.status = "paid"
            self._audit_payment(payment, verified_by, "cash_finalized")
        else:
            self._record_receipt(order, verified_by, datetime.now(timezone.utc),
                                 status="verified" if record_only else "paid",
                                 receipt_status="recorded", action="cash_verified" if record_only else "cash_received")
        await self.db.flush()
        return payment

    async def reconcile_cash(self, order_id: UUID, amount_cents: int, received_at: datetime, staff_id: UUID):
        order = await OrderService(self.db).get_order(order_id, lock=True)
        payment = order.payment
        if payment is None:
            raise HTTPException(status_code=404, detail="Payment not found")
        if payment.method == "sandbox":
            raise HTTPException(status_code=409, detail="Sandbox payments cannot be reconciled as cash")
        if payment.amount_cents != order.total_cents:
            raise HTTPException(status_code=409, detail="The saved order and payment totals differ. Review the order before recording cash.")
        if amount_cents != payment.amount_cents:
            raise ValueError(f"Enter the exact recorded amount of PKR {payment.amount_cents / 100:,.2f}")
        received_at = received_at.astimezone(timezone.utc)
        if payment.status == "paid" or payment.receipt_status is not None:
            if (payment.receipt_status == "reconciled" and payment.received_at is not None
                    and received_at == _with_timezone(payment.received_at)):
                return payment
            raise HTTPException(status_code=409, detail="Cash is already recorded for this order")
        if received_at > datetime.now(timezone.utc):
            raise ValueError("Receipt time cannot be in the future")
        if order.status in {"cancelled", "rejected"} and (
            order.cancelled_at is None or received_at >= _with_timezone(order.cancelled_at)
        ):
            raise ValueError("Receipt must predate cancellation or rejection")
        self._record_receipt(order, staff_id, received_at,
                             status="paid", receipt_status="reconciled", action="cash_reconciled")
        await self.db.flush()
        return payment

    def _record_receipt(self, order, staff_id: UUID, received_at: datetime, *,
                        status: str, receipt_status: str, action: str) -> None:
        payment = order.payment
        payment.status = status
        payment.receipt_recorded_by = staff_id
        payment.received_at = received_at
        payment.receipt_status = receipt_status
        if payment.verified_by is None:
            payment.verified_by = staff_id
            payment.verified_at = datetime.now(timezone.utc)
        self._audit_payment(payment, staff_id, action)
        self.db.add(Notification(user_id=order.user_id, order_id=order.id,
                                 title="Cash payment received", message="Your cash payment was recorded."))

    def _audit_payment(self, payment: Payment, staff_id: UUID, action: str) -> None:
        self.db.add(AuditLog(
            user_id=staff_id, target_id=payment.id, target_table="payments", action=action,
            details={"order_id": str(payment.order_id), "amount_cents": payment.amount_cents,
                     "method": payment.method, "status": payment.status, "receipt_status": payment.receipt_status,
                     "receipt_recorded_by": str(payment.receipt_recorded_by),
                     "received_at": _with_timezone(payment.received_at).isoformat()},
        ))

    async def get_payment_by_order(self, order_id: UUID, customer_id: UUID | None):
        order = await OrderService(self.db).get_order(order_id, customer_id)
        if not order.payment:
            raise HTTPException(status_code=404, detail="Payment not found")
        return order.payment


def _with_timezone(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=timezone.utc)
