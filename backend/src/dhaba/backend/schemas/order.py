"""Order-related schemas."""

from datetime import datetime
from pydantic import BaseModel, Field
from typing import Literal, Optional, List
from uuid import UUID


class OrderItemCreate(BaseModel):
    food_id: UUID
    quantity: int = Field(ge=1, le=20)
    portion_size: Literal["regular", "large", "family"] = "regular"
    customization_ids: list[UUID] = Field(default_factory=list, max_length=40)


class OrderCreate(BaseModel):
    items: List[OrderItemCreate] = Field(min_length=1, max_length=50)
    pickup_delivery: Literal["pickup", "delivery"]
    delivery_address: Optional[str] = Field(default=None, max_length=500)
    payment_method: Literal["advance_deposit", "cod", "pickup", "sandbox"] | None = None
    special_instructions: str | None = Field(default=None, max_length=500)
    expected_total_cents: int | None = Field(default=None, ge=0)


class OrderItemResponse(BaseModel):
    id: UUID
    food_id: UUID
    quantity: int
    portion_size: str
    customization_ids: List[str]
    food_name: str
    customization_names: list[str] | None = None
    price_cents: int
    subtotal_cents: int

    model_config = {"from_attributes": True}


class OrderResponse(BaseModel):
    id: UUID
    user_id: UUID
    status: str
    total_cents: int
    subtotal_cents: int
    tax_cents: int
    delivery_fee_cents: int
    pickup_delivery: str
    delivery_address: Optional[str]
    delivery_distance_km: Optional[float]
    portion_size: str
    created_at: datetime
    items: List[OrderItemResponse] = Field(validation_alias="order_items")
    payment_status: Optional[str] = None
    payment_method: str | None = None
    special_instructions: str | None = None

    model_config = {"from_attributes": True}


class OrderCancellationResponse(OrderResponse):
    ingredients_restored: bool | None
    refund_cents: Literal[0] = 0  # This endpoint does not move cash.


class OrderModify(BaseModel):
    item_id: UUID | None = None
    quantity: Optional[int] = Field(None, ge=1, le=20)
    customization_ids: list[UUID] | None = Field(default=None, max_length=40)
    portion_size: Literal["regular", "large", "family"] | None = None


class KitchenOrderResponse(BaseModel):
    id: UUID
    status: str
    created_at: datetime
    updated_at: datetime
    preparation_block_reason: str | None
    special_instructions: str | None
    estimated_preparation_seconds: int
    estimated_ready_at: datetime | None
    order_items: list["KitchenItemResponse"]

    model_config = {"from_attributes": True}


class KitchenItemResponse(OrderItemResponse):
    food_name: str


class KitchenCapacity(BaseModel):
    orders_preparing: int
    orders_waiting: int
    max_simultaneous_preparing: int
    slots_available: int


class KitchenBoard(BaseModel):
    waiting: list[KitchenOrderResponse]
    active: list[KitchenOrderResponse]
    ready: list[KitchenOrderResponse]
    status: KitchenCapacity
    checked_at: datetime


class OrderStatusUpdate(BaseModel):
    status: str
