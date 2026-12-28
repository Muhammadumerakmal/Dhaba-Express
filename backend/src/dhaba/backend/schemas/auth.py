"""Authentication schemas."""

from typing import Literal
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field


class UserRegister(BaseModel):
    username: str = Field(min_length=3, max_length=50)
    email: EmailStr = Field(max_length=100)
    password: str = Field(min_length=8, max_length=128)


class UserLogin(BaseModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=128)
    role: Literal["customer", "admin", "kitchen_staff", "staff"] | None = None


class RefreshRequest(BaseModel):
    refresh_token: str | None = Field(default=None, max_length=4096)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    refresh_token: str | None
    session_id: UUID
    user: "UserResponse"


class UserResponse(BaseModel):
    id: UUID
    username: str
    email: str
    role: str
    is_active: bool
    can_verify_cash: bool = False
    can_manage_menu: bool = False

    model_config = {"from_attributes": True}


# Forward reference resolution
TokenResponse.model_rebuild()
