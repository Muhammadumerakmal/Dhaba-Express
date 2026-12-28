"""Support ticket API routes."""

from uuid import UUID
from fastapi import APIRouter, HTTPException, Query, status

from dhaba.backend.api.deps import DbDep, CurrentUser, AdminUser, CustomerUser
from dhaba.backend.models.audit_log import AuditLog
from dhaba.backend.models.notification import Notification
from dhaba.backend.repositories.support_ticket import SupportTicketRepository
from dhaba.backend.services.support import SupportService
from dhaba.backend.schemas.support import SupportTicketCreate, SupportTicketResponse, AdminReply

router = APIRouter(prefix="/support", tags=["support"])


@router.post("/tickets", response_model=SupportTicketResponse, status_code=status.HTTP_201_CREATED)
async def create_ticket(ticket_data: SupportTicketCreate, db: DbDep, current_user: CustomerUser):
    """Submit a new support ticket."""
    service = SupportService(db)
    ticket = await service.create_ticket(
        user_id=current_user.id,
        subject=ticket_data.subject,
        message=ticket_data.message,
    )
    return ticket


@router.get("/tickets", response_model=list[SupportTicketResponse])
async def get_tickets(db: DbDep, current_user: CurrentUser, status: str | None = None,
                      offset: int = Query(0, ge=0)):
    """Get tickets for current user or all (admin)."""
    service = SupportService(db)
    if current_user.role == "admin":
        return await service.get_all_tickets(status=status, skip=offset)
    if current_user.role != "customer":
        raise HTTPException(status_code=403, detail="Insufficient permissions")
    return await service.get_user_tickets(current_user.id, skip=offset)


@router.get("/tickets/{ticket_id}", response_model=SupportTicketResponse)
async def get_ticket(ticket_id: UUID, db: DbDep, user: CurrentUser):
    ticket = await SupportTicketRepository(db).get_by_id(ticket_id)
    if not ticket or not (user.role == "admin" or (user.role == "customer" and ticket.user_id == user.id)):
        raise HTTPException(status_code=404, detail="Ticket not found")
    return ticket


@router.put("/tickets/{ticket_id}/reply", response_model=SupportTicketResponse)
async def admin_reply(
    ticket_id: UUID, reply_data: AdminReply, db: DbDep, admin: AdminUser
):
    """Admin replies to a support ticket."""
    service = SupportService(db)
    ticket = await service.admin_reply(
        ticket_id, reply_data.reply, reply_data.status
    )
    if not ticket:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Ticket not found")
    db.add(AuditLog(user_id=admin.id, action="ticket_replied", target_table="support_tickets", target_id=ticket_id))
    db.add(Notification(user_id=ticket.user_id, title="Support ticket updated",
                        message=f"Your ticket is {ticket.status.replace('_', ' ')}."))
    return ticket
