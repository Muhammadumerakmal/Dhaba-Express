"""Delivery API routes."""

from uuid import UUID
from fastapi import APIRouter, HTTPException, status

from dhaba.backend.api.deps import DbDep, AdminUser, CurrentUser
from dhaba.backend.core.provider_http import ProviderHttp
from dhaba.backend.services.delivery import DeliveryService
from dhaba.backend.models.audit_log import AuditLog
from dhaba.backend.schemas.delivery import (
    DeliveryAddressQuote,
    DeliveryZoneCreate,
    DeliveryZoneResponse,
    DeliveryZoneUpdate,
    DeliveryFeeCalculate,
    DeliveryFeeResponse,
)

router = APIRouter(prefix="/delivery", tags=["delivery"])
admin_router = APIRouter(prefix="/admin/delivery-zones", tags=["delivery"])


@router.get("/zones", response_model=list[DeliveryZoneResponse])
@admin_router.get("", response_model=list[DeliveryZoneResponse])
async def get_zones(db: DbDep, admin: AdminUser):
    """Get all delivery zones."""
    service = DeliveryService(db)
    return await service.get_zones()


@router.post("/zones", response_model=DeliveryZoneResponse, status_code=status.HTTP_201_CREATED)
@admin_router.post("", response_model=DeliveryZoneResponse, status_code=status.HTTP_201_CREATED)
async def create_zone(zone_data: DeliveryZoneCreate, db: DbDep, admin: AdminUser):
    """Create a new delivery zone (admin only)."""
    service = DeliveryService(db)
    zone = await service.create_zone(zone_data.model_dump())
    db.add(AuditLog(user_id=admin.id, action="delivery_zone_created", target_table="delivery_zones", target_id=zone.id))
    return zone


@router.put("/zones/{zone_id}", response_model=DeliveryZoneResponse)
@admin_router.put("/{zone_id}", response_model=DeliveryZoneResponse)
async def update_zone(
    zone_id: UUID, update_data: DeliveryZoneUpdate, db: DbDep, admin: AdminUser
):
    """Update delivery zone configuration (admin only)."""
    service = DeliveryService(db)
    zone = await service.update_zone(zone_id, update_data.model_dump(exclude_none=True))
    if not zone:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Zone not found")
    db.add(AuditLog(user_id=admin.id, action="delivery_zone_updated", target_table="delivery_zones", target_id=zone_id))
    return zone


@router.post("/fee", response_model=DeliveryFeeResponse)
async def calculate_fee(fee_data: DeliveryFeeCalculate, db: DbDep, current_user: CurrentUser):
    """Calculate delivery fee based on distance."""
    service = DeliveryService(db)
    result = await service.calculate_fee(fee_data.distance_km, fee_data.is_delivery)
    return result


@admin_router.post("/quote", response_model=DeliveryFeeResponse)
async def quote_address(quote: DeliveryAddressQuote, db: DbDep, admin: AdminUser, client: ProviderHttp):
    """Check an address against the live distance provider and active zones."""
    return await DeliveryService(db, client).quote_address(quote.address)
