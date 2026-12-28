"""Restaurant inventory ingredient model."""

from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, Index, Integer, String, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.recipe import Recipe


class Ingredient(TimestampMixin, UUIDMixin, Base):
    """Restaurant inventory ingredient."""

    __tablename__ = "ingredients"

    name: Mapped[str] = mapped_column(String(50), nullable=False, index=True)
    unit: Mapped[str] = mapped_column(String(20), nullable=False)  # kg, grams, pcs
    current_stock: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    minimum_stock: Mapped[int] = mapped_column(Integer, default=0, nullable=False, index=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    __table_args__ = (
        CheckConstraint("current_stock >= 0 AND minimum_stock >= 0", name="ck_ingredient_stock"),
        Index("ix_ingredients_low_stock", "id", postgresql_where=text("is_active AND current_stock <= minimum_stock")),
    )

    # Relationships
    recipes: Mapped[list["Recipe"]] = relationship(
        "Recipe", back_populates="ingredient", cascade="all, delete-orphan"
    )

    @property
    def is_low_stock(self) -> bool:
        """Check if ingredient is below minimum stock threshold."""
        return self.current_stock <= self.minimum_stock

    def __repr__(self) -> str:
        return f"<Ingredient(name={self.name}, stock={self.current_stock})>"
