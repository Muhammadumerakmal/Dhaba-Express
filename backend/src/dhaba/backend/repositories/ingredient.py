"""Ingredient repository for data access operations."""

from uuid import UUID
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from dhaba.backend.models.ingredient import Ingredient


class IngredientRepository:
    """Repository for Ingredient model operations."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_by_id(self, ingredient_id: UUID, *, lock: bool = False) -> Ingredient | None:
        query = select(Ingredient).where(Ingredient.id == ingredient_id)
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def get_all(
        self, skip: int = 0, limit: int = 100, low_stock_only: bool = False
    ) -> list[Ingredient]:
        query = select(Ingredient)
        if low_stock_only:
            query = query.where(
                and_(
                    Ingredient.current_stock <= Ingredient.minimum_stock,
                    Ingredient.is_active.is_(True),
                )
            )
        query = query.offset(skip).limit(limit)
        result = await self.db.execute(query)
        return list(result.scalars().all())

    async def create(self, ingredient: Ingredient) -> Ingredient:
        self.db.add(ingredient)
        await self.db.flush()
        await self.db.refresh(ingredient)
        return ingredient

    async def update(self, ingredient_id: UUID, **kwargs) -> Ingredient | None:
        ingredient = await self.get_by_id(ingredient_id, lock=True)
        if ingredient:
            for key, value in kwargs.items():
                setattr(ingredient, key, value)
            await self.db.flush()
            await self.db.refresh(ingredient)
        return ingredient
