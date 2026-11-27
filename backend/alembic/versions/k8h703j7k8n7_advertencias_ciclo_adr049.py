"""perfil: advertencias_ciclo; conteo_marcas solo sanciones (ADR-049)

Revision ID: k8h703j7k8n7
Revises: j7g692i6j7m6
Create Date: 2026-11-27 06:05:00.000000
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "k8h703j7k8n7"
down_revision: Union[str, Sequence[str], None] = "j7g692i6j7m6"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "perfil_cliente",
        sa.Column("advertencias_ciclo", sa.Integer(), nullable=False, server_default="0"),
    )
    op.add_column(
        "perfil_proveedor",
        sa.Column("advertencias_ciclo", sa.Integer(), nullable=False, server_default="0"),
    )
    op.execute(
        """
        UPDATE perfil_cliente AS p SET
            conteo_marcas = COALESCE((
                SELECT COUNT(*) FROM sancion AS s
                WHERE s.perfil_cliente_id = p.id AND s.tipo = 'sancion'
            ), 0),
            advertencias_ciclo = COALESCE((
                SELECT COUNT(*) FROM sancion AS s
                WHERE s.perfil_cliente_id = p.id AND s.tipo = 'advertencia'
            ), 0) % 3,
            bloqueado = CASE
                WHEN COALESCE((
                    SELECT COUNT(*) FROM sancion AS s
                    WHERE s.perfil_cliente_id = p.id AND s.tipo = 'sancion'
                ), 0) >= 3 THEN TRUE
                ELSE FALSE
            END
        """
    )
    op.execute(
        """
        UPDATE perfil_proveedor AS p SET
            conteo_marcas = COALESCE((
                SELECT COUNT(*) FROM sancion AS s
                WHERE s.perfil_proveedor_id = p.id AND s.tipo = 'sancion'
            ), 0),
            advertencias_ciclo = COALESCE((
                SELECT COUNT(*) FROM sancion AS s
                WHERE s.perfil_proveedor_id = p.id AND s.tipo = 'advertencia'
            ), 0) % 3,
            bloqueado = CASE
                WHEN COALESCE((
                    SELECT COUNT(*) FROM sancion AS s
                    WHERE s.perfil_proveedor_id = p.id AND s.tipo = 'sancion'
                ), 0) >= 3 THEN TRUE
                ELSE FALSE
            END
        """
    )
    op.alter_column("perfil_cliente", "advertencias_ciclo", server_default=None)
    op.alter_column("perfil_proveedor", "advertencias_ciclo", server_default=None)


def downgrade() -> None:
    op.drop_column("perfil_proveedor", "advertencias_ciclo")
    op.drop_column("perfil_cliente", "advertencias_ciclo")