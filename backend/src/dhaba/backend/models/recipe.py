"""Recipe model - ingredient requirements for food items."""

import uuid
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Integer, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.food import Food
    from dhaba.backend.models.ingredient import Ingredient


class Recipe(TimestampMixin, UUIDMixin, Base):
    """Ingredient requirement for a food item."""

    __tablename__ = "recipes"

    food_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("foods.id"), nullable=False, index=True
    )
    ingredient_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("ingredients.id"), nullable=False, index=True
    )
    base_quantity: Mapped[int] = mapped_column(Integer, nullable=False)
    adjust_per_portion: Mapped[int] = mapped_column(Integer, nullable=False)
    adjust_per_customization: Mapped[int] = mapped_column(Integer, nullable=False)

    __table_args__ = (
        UniqueConstraint("food_id", "ingredient_id", name="uq_recipe_food_ingredient"),
    )

    # Relationships
    food: Mapped["Food"] = relationship("Food", back_populates="recipes")
    ingredient: Mapped["Ingredient"] = relationship("Ingredient", back_populates="recipes")

    def __repr__(self) -> str:
        return f"<Recipe(food_id={self.food_id}, ingredient_id={self.ingredient_id})>"
