"""Payment model for cash payment tracking."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint, Uuid
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.order import Order
    from dhaba.backend.models.user import User


class Payment(TimestampMixin, UUIDMixin, Base):
    """Cash payment record for an order."""

    __tablename__ = "payments"

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("orders.id"),
        unique=True,
        nullable=False,
        index=True,
    )
    method: Mapped[str] = mapped_column(
        String(20), nullable=False  # advance_deposit, cod, pickup
    )
    status: Mapped[str] = mapped_column(
        String(15), default="pending", nullable=False, index=True
    )  # pending, verified, paid
    amount_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    verified_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=True,
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    receipt_recorded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True,
    )
    received_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    receipt_status: Mapped[str | None] = mapped_column(String(12), nullable=True)

    __table_args__ = (
        CheckConstraint("amount_cents > 0", name="check_positive_amount"),
        CheckConstraint(
            "method IN ('advance_deposit', 'cod', 'pickup', 'sandbox')",
            name="check_valid_payment_method",
        ),
        CheckConstraint(
            "status IN ('pending', 'verified', 'paid', 'failed')",
            name="check_valid_payment_status",
        ),
        CheckConstraint(
            "(receipt_status IS NULL AND received_at IS NULL AND receipt_recorded_by IS NULL) OR "
            "(receipt_status IS NOT NULL AND receipt_status IN ('recorded', 'reconciled') AND "
            "received_at IS NOT NULL AND receipt_recorded_by IS NOT NULL AND status IN ('verified', 'paid'))",
            name="ck_payments_receipt_details",
        ),
    )

    # Relationships
    order: Mapped["Order"] = relationship("Order", back_populates="payment")
    verified_by_user: Mapped["User | None"] = relationship(
        "User", foreign_keys=[verified_by], back_populates="payments"
    )

    def __repr__(self) -> str:
        return f"<Payment(order_id={self.order_id}, method={self.method}, status={self.status})>"


class SandboxPaymentAttempt(TimestampMixin, UUIDMixin, Base):
    __tablename__ = "sandbox_payment_attempts"

    payment_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("payments.id"))
    request_key: Mapped[uuid.UUID] = mapped_column(Uuid)
    status: Mapped[str] = mapped_column(String(15))
    amount_cents: Mapped[int] = mapped_column(Integer)

    __table_args__ = (
        UniqueConstraint("payment_id", "request_key", name="uq_sandbox_payment_request"),
        CheckConstraint("status IN ('paid', 'failed')", name="ck_sandbox_attempt_status"),
        CheckConstraint("amount_cents > 0", name="ck_sandbox_attempt_amount"),
    )
