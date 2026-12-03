from decimal import Decimal
from uuid import UUID

from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.entities import (
    Calificacion,
    CategoriaServicio,
    PerfilProveedor,
    PerfilProveedorCategoria,
    Servicio,
    Solicitud,
)
from app.models.enums import EstadoServicio, LadoCalificacion


async def categorias_del_proveedor(session: AsyncSession, perfil_proveedor_id: UUID) -> list[str]:
    ids = {
        item.categoria_id
        for item in (await session.exec(select(PerfilProveedorCategoria))).all()
        if item.perfil_proveedor_id == perfil_proveedor_id
    }
    nombres = [
        item.nombre
        for item in (await session.exec(select(CategoriaServicio))).all()
        if item.id in ids
    ]
    nombres.sort(key=lambda item: item.casefold())
    return nombres


async def ids_categorias_del_proveedor(session: AsyncSession, perfil_proveedor_id: UUID) -> set[UUID]:
    return {
        item.categoria_id
        for item in (await session.exec(select(PerfilProveedorCategoria))).all()
        if item.perfil_proveedor_id == perfil_proveedor_id
    }


async def ficha_oferente(
    session: AsyncSession,
    *,
    perfil_proveedor_id: UUID,
    perfil_cliente_id: UUID,
    solicitud: Solicitud,
) -> dict:
    categorias = await categorias_del_proveedor(session, perfil_proveedor_id)
    servicios = list((await session.exec(select(Servicio))).all())
    propios = [item for item in servicios if item.perfil_proveedor_id == perfil_proveedor_id]
    ids_propios = {item.id for item in propios}
    solicitudes = {item.id: item for item in (await session.exec(select(Solicitud))).all()}
    cerrados_con_cliente = sum(
        1
        for item in propios
        if item.estado == EstadoServicio.cerrado
        and solicitudes.get(item.solicitud_id) is not None
        and solicitudes[item.solicitud_id].perfil_cliente_id == perfil_cliente_id
    )
    manuales = [
        item
        for item in (await session.exec(select(Calificacion))).all()
        if item.servicio_id in ids_propios
        and item.lado == LadoCalificacion.cliente
        and not item.es_automatica
    ]
    n = len(manuales)
    promedio = None
    if n:
        suma = sum((item.valor for item in manuales), Decimal("0"))
        promedio = round(float(suma / Decimal(n)), 2)
    perfil = await session.get(PerfilProveedor, perfil_proveedor_id)
    return {
        "proveedor": perfil.nombre_comercial.strip() if perfil and perfil.nombre_comercial else "Proveedor",
        "categorias": categorias,
        "promedio_manual": promedio,
        "n_calificaciones_manuales": n,
        "servicios_cerrados_con_cliente": cerrados_con_cliente,
        "dirigida": solicitud.dirigida_a_perfil_proveedor_id == perfil_proveedor_id,
    }


async def hay_cobertura(session: AsyncSession, categoria_id: UUID) -> bool:
    from app.models.entities import PerfilProveedor

    activos = {
        item.id
        for item in (await session.exec(select(PerfilProveedor))).all()
        if not item.bloqueado
    }
    for rel in (await session.exec(select(PerfilProveedorCategoria))).all():
        if rel.categoria_id == categoria_id and rel.perfil_proveedor_id in activos:
            return True
    return False


async def proveedores_de_categoria(session: AsyncSession, categoria_id: UUID) -> list[UUID]:
    from app.models.entities import PerfilProveedor

    activos = {
        item.id
        for item in (await session.exec(select(PerfilProveedor))).all()
        if not item.bloqueado
    }
    ids: list[UUID] = []
    vistos: set[UUID] = set()
    for rel in (await session.exec(select(PerfilProveedorCategoria))).all():
        if rel.categoria_id != categoria_id or rel.perfil_proveedor_id not in activos:
            continue
        if rel.perfil_proveedor_id in vistos:
            continue
        vistos.add(rel.perfil_proveedor_id)
        ids.append(rel.perfil_proveedor_id)
    return ids
