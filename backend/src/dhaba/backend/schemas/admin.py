"""Admin dashboard schemas."""

from pydantic import BaseModel, EmailStr, Field
from typing import Dict, List, Literal, Optional


class DashboardStats(BaseModel):
    total_orders: int
    orders_by_status: Dict[str, int]
    total_revenue_cents: int
    average_order_value_cents: int
    low_stock_ingredients: int


class StaffCreate(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    email: EmailStr = Field(max_length=100)
    role: Literal["kitchen_staff", "staff"] = "kitchen_staff"
    password: str = Field(min_length=8, max_length=128)


class TaxConfig(BaseModel):
    tax_percentage: float = Field(ge=0, le=100)


class TaxResponse(BaseModel):
    tax_percentage: float
    is_active: bool

    model_config = {"from_attributes": True}


class ReportResponse(BaseModel):
    period_start: Optional[str] = None
    period_end: Optional[str] = None
    total_orders: int
    total_revenue_cents: int
    best_selling_items: List[dict]
    ingredient_consumption: List[dict]
    payment_reports: List[dict]
    sales_trend: List[dict]
    weekly_sales: List[dict] = Field(default_factory=list)
    monthly_sales: List[dict] = Field(default_factory=list)
    orders_by_status: dict[str, int] = Field(default_factory=dict)
    staff_activity: List[dict] = Field(default_factory=list)
    inventory_status: List[dict]
    format: str = "json"
    note: str | None = None
