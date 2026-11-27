"""varias reclamaciones abiertas por servicio (ADR-050)

Revision ID: l9i814k8l9o8
Revises: k8h703j7k8n7
Create Date: 2026-11-27 12:30:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "l9i814k8l9o8"
down_revision: Union[str, Sequence[str], None] = "k8h703j7k8n7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("reclamacion_abierta_por_servicio", table_name="reclamacion")


def downgrade() -> None:
    op.create_index(
        "reclamacion_abierta_por_servicio",
        "reclamacion",
        ["servicio_id"],
        unique=True,
        postgresql_where=sa.text("estado = 'abierta'"),
    )
