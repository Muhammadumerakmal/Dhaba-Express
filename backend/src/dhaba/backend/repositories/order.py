"""Order repository for data access operations."""

from uuid import UUID
from sqlalchemy import select, and_, desc, func, or_, update
from sqlalchemy.ext.asyncio import AsyncSession

from dhaba.backend.models.order import Order
from dhaba.backend.models.payment import Payment
from dhaba.backend.models.user import User


_FIFO = (func.coalesce(Order.confirmed_at, Order.created_at), Order.created_at, Order.id)


class OrderRepository:
    """Repository for Order model operations."""

    def __init__(self, db: AsyncSession):
        self.db = db

    async def get_checkout(self, user_id: UUID, checkout_key: UUID) -> Order | None:
        # Serialize retries before they can reserve stock. The lock lasts through commit.
        if self.db.get_bind().dialect.name == "postgresql":
            await self.db.execute(select(User.id).where(User.id == user_id).with_for_update(key_share=True))
        else:
            # SQLite has no row locks. Acquire its write lock without changing the account.
            await self.db.execute(update(User).where(User.id == user_id).values(updated_at=User.updated_at))
        return await self.db.scalar(select(Order).where(Order.user_id == user_id, Order.checkout_key == checkout_key))

    async def get_by_id(self, order_id: UUID, *, lock: bool = False) -> Order | None:
        query = select(Order).where(Order.id == order_id)
        if lock:
            query = query.with_for_update().execution_options(populate_existing=True)
        result = await self.db.execute(query)
        return result.scalar_one_or_none()

    async def get_by_user(
        self, user_id: UUID, skip: int = 0, limit: int = 100, status: str | None = None
    ) -> list[Order]:
        query = select(Order).where(Order.user_id == user_id)
        if status:
            query = query.where(Order.status == status)
        query = query.order_by(desc(Order.created_at), Order.id).offset(skip).limit(limit)
        result = await self.db.execute(query)
        return list(result.scalars().all())

    async def get_all(
        self,
        skip: int = 0,
        limit: int = 100,
        status: str | None = None,
        user_id: UUID | None = None,
        statuses: tuple[str, ...] | None = None,
    ) -> list[Order]:
        query = select(Order)
        conditions = []
        if status:
            conditions.append(Order.status == status)
        if statuses:
            conditions.append(Order.status.in_(statuses))
        if user_id:
            conditions.append(Order.user_id == user_id)
        if conditions:
            query = query.where(and_(*conditions))
        query = query.order_by(desc(Order.created_at), Order.id).offset(skip).limit(limit)
        result = await self.db.execute(query)
        return list(result.scalars().all())

    async def get_waiting_orders(self) -> list[Order]:
        """Get orders in waiting status ordered FIFO by confirmed_at."""
        result = await self.db.execute(
            select(Order)
            .where(Order.status == "waiting")
            .order_by(*_FIFO)
        )
        return list(result.scalars().all())

    async def kitchen_board_orders(self) -> list[Order]:
        ready = select(Order.id).where(Order.status == "ready").order_by(Order.updated_at.desc(), Order.id).limit(25)
        result = await self.db.scalars(select(Order).where(
            or_(Order.status.in_(("waiting", "preparing", "cooked")), Order.id.in_(ready)),
        ).order_by(*_FIFO))
        return list(result.all())

    async def get_preparing_count(self) -> int:
        """Count orders currently in preparing status."""
        return await self.db.scalar(select(func.count()).select_from(Order).where(Order.status == "preparing"))

    async def first_eligible_waiting_id(self) -> UUID | None:
        return await self.db.scalar(
            select(Order.id).join(Payment, Payment.order_id == Order.id)
            .where(Order.status == "waiting", or_(
                Payment.method.in_(("pickup", "cod")),
                (Payment.method == "advance_deposit") & (Payment.status.in_(("verified", "paid"))),
                (Payment.method == "sandbox") & (Payment.status == "paid"),
            ))
            .order_by(*_FIFO).limit(1)
        )

    async def create(self, order: Order) -> Order:
        self.db.add(order)
        await self.db.flush()
        await self.db.refresh(order)
        return order

    async def update(self, order_id: UUID, **kwargs) -> Order | None:
        order = await self.get_by_id(order_id)
        if order:
            for key, value in kwargs.items():
                setattr(order, key, value)
            await self.db.flush()
            await self.db.refresh(order)
        return order
