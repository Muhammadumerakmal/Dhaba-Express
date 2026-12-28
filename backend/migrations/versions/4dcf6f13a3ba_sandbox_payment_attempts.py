"""Record sandbox attempts and optional kitchen instructions."""

import sqlalchemy as sa
from alembic import op

revision = "4dcf6f13a3ba"
down_revision = "2a963d6aa420"
branch_labels = None
depends_on = None


def set_payment_checks(*, sandbox: bool):
    methods = "'advance_deposit', 'cod', 'pickup'" + (", 'sandbox'" if sandbox else "")
    statuses = "'pending', 'verified', 'paid'" + (", 'failed'" if sandbox else "")
    with op.batch_alter_table("payments") as batch:
        batch.drop_constraint("check_valid_payment_method", type_="check")
        batch.drop_constraint("check_valid_payment_status", type_="check")
        batch.create_check_constraint("check_valid_payment_method", f"method IN ({methods})")
        batch.create_check_constraint("check_valid_payment_status", f"status IN ({statuses})")


def upgrade():
    op.add_column("orders", sa.Column("special_instructions", sa.String(500)))
    set_payment_checks(sandbox=True)
    op.create_table(
        "sandbox_payment_attempts",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("payment_id", sa.Uuid(), sa.ForeignKey("payments.id"), nullable=False),
        sa.Column("request_key", sa.Uuid(), nullable=False),
        sa.Column("status", sa.String(15), nullable=False),
        sa.Column("amount_cents", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.UniqueConstraint("payment_id", "request_key", name="uq_sandbox_payment_request"),
        sa.CheckConstraint("status IN ('paid', 'failed')", name="ck_sandbox_attempt_status"),
        sa.CheckConstraint("amount_cents > 0", name="ck_sandbox_attempt_amount"),
    )


def downgrade():
    # Existing sandbox orders must be retained. A database containing them cannot use the old payment constraint.
    set_payment_checks(sandbox=False)
    op.drop_table("sandbox_payment_attempts")
    op.drop_column("orders", "special_instructions")
