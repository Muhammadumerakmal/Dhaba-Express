"""Store a Cloudinary URL for each uploaded menu image."""

import sqlalchemy as sa
from alembic import op

revision = "ce7f873341d2"
down_revision = "4dcf6f13a3ba"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("foods", sa.Column("image_url", sa.String(500)))


def downgrade():
    op.drop_column("foods", "image_url")
