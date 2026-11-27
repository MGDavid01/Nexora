"""sancion: el mismo codigo puede repetirse (ADR-048)

Revision ID: j7g692i6j7m6
Revises: i6f581h5i6l5
Create Date: 2026-11-26 20:40:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "j7g692i6j7m6"
down_revision: Union[str, Sequence[str], None] = "i6f581h5i6l5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index("sancion_codigo_proveedor_unico", table_name="sancion")
    op.drop_index("sancion_codigo_cliente_unico", table_name="sancion")


def downgrade() -> None:
    op.create_index(
        "sancion_codigo_cliente_unico",
        "sancion",
        ["perfil_cliente_id", "codigo"],
        unique=True,
        postgresql_where=sa.text("perfil_cliente_id IS NOT NULL"),
    )
    op.create_index(
        "sancion_codigo_proveedor_unico",
        "sancion",
        ["perfil_proveedor_id", "codigo"],
        unique=True,
        postgresql_where=sa.text("perfil_proveedor_id IS NOT NULL"),
    )
