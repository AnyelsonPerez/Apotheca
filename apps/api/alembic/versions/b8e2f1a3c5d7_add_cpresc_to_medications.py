"""add cpresc column to medications

Revision ID: b8e2f1a3c5d7
Revises: a3f7c1e2b9d4
Create Date: 2026-11-30 08:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b8e2f1a3c5d7'
down_revision: Union[str, Sequence[str], None] = 'a3f7c1e2b9d4'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('medications', sa.Column('cpresc', sa.String(100), nullable=True))
    # Backfill cpresc from stored CIMA_data JSON for existing medications
    op.execute("""
        UPDATE medications
        SET cpresc = json_extract(CIMA_data, '$.cpresc')
        WHERE CIMA_data IS NOT NULL
          AND cpresc IS NULL
          AND json_extract(CIMA_data, '$.cpresc') IS NOT NULL
    """)
    # Backfill prescription from stored receta field for consistency
    op.execute("""
        UPDATE medications
        SET prescription = CASE
            WHEN json_extract(CIMA_data, '$.receta') = 1 THEN 1
            ELSE 0
        END
        WHERE CIMA_data IS NOT NULL
          AND json_extract(CIMA_data, '$.receta') IS NOT NULL
    """)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column('medications', 'cpresc')
