"""Delivery service - distance calculation, fee calculation, zone management."""

from uuid import UUID
import httpx2
from fastapi import HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from dhaba.backend.core.config import settings
from dhaba.backend.core.provider_http import provider_client
from dhaba.backend.repositories.delivery_zone import DeliveryZoneRepository
from dhaba.backend.models.delivery_zone import DeliveryZone


class DeliveryService:
    """Delivery business logic service."""

    def __init__(self, db: AsyncSession, client: httpx2.AsyncClient | None = None):
        self.client = client
        self.db = db
        self.zone_repo = DeliveryZoneRepository(db)

    async def get_zones(self):
        """Get all delivery zones."""
        return await self.zone_repo.get_all()

    async def create_zone(self, zone_data: dict):
        """Create a new delivery zone."""
        zone = DeliveryZone(**zone_data)
        return await self.zone_repo.create(zone)

    async def update_zone(self, zone_id: UUID, update_data: dict):
        """Update delivery zone configuration."""
        return await self.zone_repo.update(zone_id, **update_data)

    async def calculate_fee(self, distance_km: float, is_delivery: bool = True):
        """Calculate delivery fee based on distance and zone configuration."""
        if not is_delivery:
            return {
                "fee_cents": 0,
                "distance_km": 0,
                "rate_per_km": 0,
                "min_fee_cents": 0,
                "within_limit": True,
            }

        zones = await self.zone_repo.get_active()
        if not zones:
            return {
                "fee_cents": 0,
                "distance_km": distance_km,
                "rate_per_km": 0,
                "min_fee_cents": 0,
                "within_limit": False,
            }

        # Zones are configured by radius. Prefer the smallest radius that covers the route.
        zones = sorted(zones, key=lambda zone: (zone.max_distance_km, zone.name))
        zone = next((zone for zone in zones if distance_km <= zone.max_distance_km), zones[-1])
        within_limit = distance_km <= zone.max_distance_km
        fee_cents = max(int(zone.rate_per_km * distance_km), zone.min_fee_cents)

        return {
            "fee_cents": fee_cents,
            "distance_km": distance_km,
            "rate_per_km": zone.rate_per_km,
            "min_fee_cents": zone.min_fee_cents,
            "within_limit": within_limit,
            "zone_name": zone.name,
        }

    async def quote_address(self, address: str) -> dict:
        """Use the distance provider to validate an address before quoting delivery."""
        if not settings.DELIVERY_ENABLED:
            raise HTTPException(status_code=503, detail="Delivery is unavailable during this launch. Pickup is available.")
        if not settings.GOOGLE_MAPS_API_KEY or not settings.RESTAURANT_ADDRESS:
            raise HTTPException(status_code=503, detail="Delivery estimates are unavailable. Pickup is available.")
        params = {
            "origins": settings.RESTAURANT_ADDRESS,
            "destinations": address,
            "units": "metric",
            "key": settings.GOOGLE_MAPS_API_KEY,
        }
        try:
            async with provider_client(self.client) as client:
                response = await client.get(settings.GOOGLE_MAPS_DISTANCE_URL, params=params, timeout=5)
                response.raise_for_status()
                result = response.json()
            if result["status"] != "OK":
                raise ValueError("Distance provider did not return a result")
            route = result["rows"][0]["elements"][0]
            if route["status"] in {"NOT_FOUND", "ZERO_RESULTS"}:
                raise HTTPException(status_code=400, detail="Delivery address is outside the service area. Pickup is available.")
            if route["status"] != "OK":
                raise ValueError("Distance provider did not validate the route")
            distance_meters = route["distance"]["value"]
            if type(distance_meters) is not int or distance_meters < 0:
                raise ValueError("Distance provider returned an invalid distance")
            distance_km = distance_meters / 1000
        except (httpx2.HTTPError, KeyError, ValueError, IndexError, TypeError, OverflowError):
            raise HTTPException(status_code=503, detail="Delivery estimates are unavailable. Pickup is available.") from None
        quote = await self.calculate_fee(distance_km)
        if not quote["within_limit"]:
            raise HTTPException(status_code=400, detail="Delivery address is outside the service area. Pickup is available.")
        return quote
