"""Customization option for food items."""

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, String, true
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.food import Food


class Customization(TimestampMixin, UUIDMixin, Base):
    """Extra options that can be added to a food item."""

    __tablename__ = "customizations"

    food_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("foods.id"),
        nullable=False,
        index=True,
    )
    name: Mapped[str] = mapped_column(String(50), nullable=False)
    price_delta: Mapped[int] = mapped_column(Integer, nullable=False)  # cents
    is_required: Mapped[bool] = mapped_column(default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(default=True, nullable=False, server_default=true())

    # Relationships
    food: Mapped["Food"] = relationship("Food", back_populates="customizations")

    def __repr__(self) -> str:
        return f"<Customization(name={self.name}, price_delta={self.price_delta})>"
