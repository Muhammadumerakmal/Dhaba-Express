"""Order line item model."""

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, JSON
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.food import Food
    from dhaba.backend.models.order import Order


class OrderItem(TimestampMixin, UUIDMixin, Base):
    """Line item within an order."""

    __tablename__ = "order_items"

    order_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("orders.id"), nullable=False, index=True
    )
    food_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("foods.id"), nullable=False, index=True
    )
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    portion_size: Mapped[str] = mapped_column(String(10), default="regular", nullable=False)
    customization_ids: Mapped[list[str]] = mapped_column(
        JSON, default=list, nullable=False
    )
    price_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    subtotal_cents: Mapped[int] = mapped_column(Integer, nullable=False)
    food_name_snapshot: Mapped[str | None] = mapped_column(String(100), nullable=True)
    customization_names: Mapped[list[str] | None] = mapped_column(JSON, nullable=True)
    ingredients_per_unit: Mapped[dict[str, int] | None] = mapped_column(JSON, nullable=True)

    __table_args__ = (
        CheckConstraint("quantity > 0", name="check_positive_quantity"),
        CheckConstraint(
            "subtotal_cents = quantity * price_cents",
            name="check_subtotal_equals_quantity_times_price",
        ),
    )

    # Relationships
    order: Mapped["Order"] = relationship("Order", back_populates="order_items")
    food: Mapped["Food"] = relationship("Food", back_populates="order_items", lazy="joined")

    @property
    def food_name(self) -> str:
        return self.food_name_snapshot or self.food.name

    def __repr__(self) -> str:
        return f"<OrderItem(food_id={self.food_id}, quantity={self.quantity})>"
