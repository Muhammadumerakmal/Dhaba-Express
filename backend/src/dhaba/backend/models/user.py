"""User model with role-based access control."""

from datetime import datetime

from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, Integer, String, false, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.audit_log import AuditLog
    from dhaba.backend.models.order import Order
    from dhaba.backend.models.payment import Payment
    from dhaba.backend.models.support_ticket import SupportTicket

OPERATIONAL_ROLES = ("kitchen_staff", "staff")


class User(TimestampMixin, UUIDMixin, Base):
    """Registered user with role-based access control."""

    __tablename__ = "users"
    can_verify_cash: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, server_default=false())
    can_manage_menu: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False, server_default=false())

    username: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    email: Mapped[str] = mapped_column(String(100), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(128), nullable=False)
    role: Mapped[str] = mapped_column(
        String(20), nullable=False, index=True
    )  # customer, admin, kitchen_staff, staff
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    failed_logins: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    login_locked_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    __table_args__ = (
        CheckConstraint("role IN ('customer', 'admin', 'kitchen_staff', 'staff')", name="check_valid_role"),
    )

    # Relationships
    orders: Mapped[list["Order"]] = relationship(
        "Order", back_populates="user", cascade="all, delete-orphan"
    )
    payments: Mapped[list["Payment"]] = relationship(
        "Payment", foreign_keys="Payment.verified_by", back_populates="verified_by_user", cascade="all, delete-orphan"
    )
    support_tickets: Mapped[list["SupportTicket"]] = relationship(
        "SupportTicket", back_populates="user", cascade="all, delete-orphan"
    )
    audit_logs: Mapped[list["AuditLog"]] = relationship(
        "AuditLog", back_populates="actor_user", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"<User(id={self.id}, username={self.username}, role={self.role})>"
