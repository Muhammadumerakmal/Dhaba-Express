"""Delivery zone repository for data access operations."""

from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from dhaba.backend.models.delivery_zone import DeliveryZone


class DeliveryZoneRepository:
    """Repository for DeliveryZone model operations."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_all(self, skip: int = 0, limit: int = 100) -> list[DeliveryZone]:
        result = await self.db.execute(select(DeliveryZone).offset(skip).limit(limit))
        return list(result.scalars().all())

    async def get_active(self) -> list[DeliveryZone]:
        result = await self.db.execute(
            select(DeliveryZone).where(DeliveryZone.is_active.is_(True))
        )
        return list(result.scalars().all())

    async def create(self, zone: DeliveryZone) -> DeliveryZone:
        self.db.add(zone)
        await self.db.flush()
        await self.db.refresh(zone)
        return zone

    async def update(self, zone_id: UUID, **kwargs) -> DeliveryZone | None:
        zone = await self.get_by_id(zone_id)
        if zone:
            for key, value in kwargs.items():
                setattr(zone, key, value)
            await self.db.flush()
            await self.db.refresh(zone)
        return zone

    async def get_by_id(self, zone_id: UUID) -> DeliveryZone | None:
        result = await self.db.execute(
            select(DeliveryZone).where(DeliveryZone.id == zone_id)
        )
        return result.scalar_one_or_none()
