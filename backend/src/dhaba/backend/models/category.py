"""Menu category model."""

from typing import TYPE_CHECKING

from sqlalchemy import Boolean, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from dhaba.backend.core.database import Base
from dhaba.backend.models.base import TimestampMixin, UUIDMixin

if TYPE_CHECKING:
    from dhaba.backend.models.food import Food


class Category(TimestampMixin, UUIDMixin, Base):
    """Food category for menu organization."""

    __tablename__ = "categories"

    name: Mapped[str] = mapped_column(String(50), unique=True, nullable=False, index=True)
    description: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Relationships
    foods: Mapped[list["Food"]] = relationship(
        "Food", back_populates="category", cascade="all, delete-orphan"
    )

    def __repr__(self) -> str:
        return f"<Category(name={self.name})>"
