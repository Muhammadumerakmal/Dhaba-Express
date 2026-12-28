"""Delivery-related schemas."""

from typing import Annotated
from uuid import UUID
from pydantic import BaseModel, Field, StringConstraints


class DeliveryZoneCreate(BaseModel):
    name: str = Field(min_length=1, max_length=50)
    max_distance_km: float = Field(gt=0, allow_inf_nan=False)
    rate_per_km: int = Field(gt=0)
    min_fee_cents: int = Field(default=0, ge=0)
    is_active: bool = True


class DeliveryZoneUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=50)
    max_distance_km: float | None = Field(default=None, gt=0, allow_inf_nan=False)
    rate_per_km: int | None = Field(default=None, gt=0)
    min_fee_cents: int | None = Field(default=None, ge=0)
    is_active: bool | None = None


class DeliveryZoneResponse(BaseModel):
    id: UUID
    name: str
    max_distance_km: float
    rate_per_km: int
    min_fee_cents: int
    is_active: bool

    model_config = {"from_attributes": True}


class DeliveryFeeCalculate(BaseModel):
    distance_km: float = Field(ge=0, allow_inf_nan=False)
    is_delivery: bool = True


class DeliveryAddressQuote(BaseModel):
    address: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]


class DeliveryFeeResponse(BaseModel):
    fee_cents: int
    distance_km: float
    rate_per_km: int
    min_fee_cents: int
    within_limit: bool
