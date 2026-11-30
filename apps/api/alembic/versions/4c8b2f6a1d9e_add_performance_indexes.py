"""add performance indexes

Revision ID: 4c8b2f6a1d9e
Revises: a3f7c1e2b9d4
Create Date: 2026-11-30 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op


# revision identifiers, used by Alembic.
revision: str = '4c8b2f6a1d9e'
down_revision: Union[str, Sequence[str], None] = 'a3f7c1e2b9d4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


INDEXES = (
    ('ix_lots_user_id_medication_id', 'lots', ['user_id', 'medication_id']),
    ('ix_lots_user_id_expiry_date', 'lots', ['user_id', 'expiry_date']),
    ('ix_audit_logs_user_id_created_at', 'audit_logs', ['user_id', 'created_at']),
    ('ix_notification_logs_lot_id', 'notification_logs', ['lot_id']),
)


def upgrade() -> None:
    """Create indexes used by inventory and audit queries."""
    for index_name, table_name, columns in INDEXES:
        op.create_index(index_name, table_name, columns, unique=False)


def downgrade() -> None:
    """Drop the performance indexes."""
    for index_name, table_name, _columns in reversed(INDEXES):
        op.drop_index(index_name, table_name=table_name)
