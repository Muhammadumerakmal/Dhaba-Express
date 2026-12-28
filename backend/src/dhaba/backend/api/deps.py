"""API dependencies."""

from typing import Annotated
from fastapi import Depends, HTTPException

from dhaba.backend.core.database import DbSession
from dhaba.backend.core.security import (
    get_current_user,
    require_customer,
    require_admin,
    require_kitchen_staff,
    require_staff,
)
from dhaba.backend.models.user import OPERATIONAL_ROLES, User

# Re-export for convenience
CurrentUser = Annotated[User, Depends(get_current_user)]
CustomerUser = Annotated[User, Depends(require_customer)]
AdminUser = Annotated[User, Depends(require_admin)]
KitchenUser = Annotated[User, Depends(require_kitchen_staff)]
StaffUser = Annotated[User, Depends(require_staff)]
DbDep = DbSession


def require_menu_permission(user: CurrentUser) -> User:
    if user.role != "admin" and not (user.role in OPERATIONAL_ROLES and user.can_manage_menu):
        raise HTTPException(status_code=403, detail="Catalog management permission is required")
    return user


CatalogUser = Annotated[User, Depends(require_menu_permission)]
