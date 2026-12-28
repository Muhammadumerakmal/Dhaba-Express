"""Allow administrators to delegate catalog management to individual staff."""

import sqlalchemy as sa
from alembic import op

revision = "d428a9c19ed1"
down_revision = "ce7f873341d2"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("can_manage_menu", sa.Boolean(), nullable=False, server_default=sa.false()))


def downgrade():
    op.drop_column("users", "can_manage_menu")
