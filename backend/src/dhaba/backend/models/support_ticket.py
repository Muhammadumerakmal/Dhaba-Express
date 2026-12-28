"""Customer support ticket model."""

import uuid
from datetime import datetime
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, String, Text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.user import User


class SupportTicket(TimestampMixin, UUIDMixin, Base):
    """Customer support ticket."""

    __tablename__ = "support_tickets"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True
    )
    subject: Mapped[str] = mapped_column(String(100), nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="open", nullable=False, index=True)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    admin_reply: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        CheckConstraint(
            "status IN ('open', 'in_progress', 'resolved', 'closed')",
            name="check_valid_ticket_status",
        ),
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="support_tickets")

    def __repr__(self) -> str:
        return f"<SupportTicket(subject={self.subject}, status={self.status})>"
