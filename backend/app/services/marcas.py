from uuid import UUID

from fastapi import HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.adaptadores.avisos import aviso_marca
from app.models.entities import PerfilCliente, PerfilProveedor, Sancion, Usuario
from app.models.enums import TipoCuenta, TipoMarca, codigo_marca_aplica, etiqueta_codigo_marca
from app.schemas.usuarios import MarcaIn

ADVERTENCIAS_POR_SANCION = 3
SANCIONES_PARA_BLOQUEO = 3
PREFIJO_SANCION_AUTOMATICA = "Sanción automática tras tercera advertencia del ciclo."


def _bloquear_si_corresponde(perfil: PerfilCliente | PerfilProveedor) -> None:
    if perfil.conteo_marcas >= SANCIONES_PARA_BLOQUEO:
        perfil.bloqueado = True


def _sumar_sancion_al_conteo(perfil: PerfilCliente | PerfilProveedor) -> None:
    perfil.conteo_marcas += 1
    perfil.advertencias_ciclo = 0
    _bloquear_si_corresponde(perfil)


async def _avisar_marca(
    session: AsyncSession,
    usuario: Usuario,
    datos: MarcaIn,
    perfil: PerfilCliente | PerfilProveedor,
) -> None:
    """El acto de marca ya valió; un fallo de correo no lo revierte."""
    cuentas = list((await session.exec(select(Usuario))).all())
    if usuario.perfil_cliente_id is not None:
        destinos = [
            cuenta.correo
            for cuenta in cuentas
            if cuenta.perfil_cliente_id == usuario.perfil_cliente_id and cuenta.baja_procesada_en is None
        ]
        nombre = usuario.nombre
    else:
        destinos = [
            cuenta.correo
            for cuenta in cuentas
            if cuenta.perfil_proveedor_id == usuario.perfil_proveedor_id and cuenta.baja_procesada_en is None
        ]
        nombre = getattr(perfil, "nombre_comercial", None) or usuario.nombre
    try:
        await aviso_marca(
            correos=destinos,
            nombre_perfil=nombre,
            codigo=etiqueta_codigo_marca(datos.codigo),
            descripcion=datos.descripcion,
            bloqueado=perfil.bloqueado,
        )
    except Exception:  # noqa: BLE001
        return


async def _crear_sancion_automatica(
    session: AsyncSession,
    usuario: Usuario,
    perfil: PerfilCliente | PerfilProveedor,
    datos: MarcaIn,
    *,
    servicio_id: UUID | None,
    reclamacion_id: UUID | None,
) -> Sancion:
    descripcion = f"{PREFIJO_SANCION_AUTOMATICA} Motivo de la última advertencia: {datos.descripcion}"
    marca = Sancion(
        tipo=TipoMarca.sancion,
        codigo=datos.codigo,
        descripcion=descripcion,
        perfil_cliente_id=usuario.perfil_cliente_id,
        perfil_proveedor_id=usuario.perfil_proveedor_id,
        servicio_id=servicio_id,
        reclamacion_id=reclamacion_id,
    )
    session.add(marca)
    _sumar_sancion_al_conteo(perfil)
    await session.flush()
    await _avisar_marca(
        session,
        usuario,
        MarcaIn(tipo=TipoMarca.sancion, codigo=datos.codigo, descripcion=descripcion),
        perfil,
    )
    return marca


async def aplicar_efecto_marca_en_perfil(
    session: AsyncSession,
    usuario: Usuario,
    perfil: PerfilCliente | PerfilProveedor,
    datos: MarcaIn,
    *,
    servicio_id: UUID | None = None,
    reclamacion_id: UUID | None = None,
) -> Sancion | None:
    """
    Actualiza contadores y, si aplica, crea la sanción automática al tercer aviso del ciclo.
    Devuelve la sanción automática cuando se genera; si no, None.
    """
    if datos.tipo == TipoMarca.sancion:
        _sumar_sancion_al_conteo(perfil)
        await _avisar_marca(session, usuario, datos, perfil)
        return None
    perfil.advertencias_ciclo += 1
    await _avisar_marca(session, usuario, datos, perfil)
    if perfil.advertencias_ciclo < ADVERTENCIAS_POR_SANCION:
        return None
    return await _crear_sancion_automatica(
        session,
        usuario,
        perfil,
        datos,
        servicio_id=servicio_id,
        reclamacion_id=reclamacion_id,
    )


async def aplicar_marca(
    session: AsyncSession,
    usuario: Usuario,
    datos: MarcaIn,
    *,
    servicio_id: UUID | None = None,
    reclamacion_id: UUID | None = None,
) -> Sancion:
    if usuario.tipo_cuenta == TipoCuenta.administrador:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Las marcas aplican a un perfil cliente o proveedor",
        )
    if not codigo_marca_aplica(datos.codigo, usuario.tipo_cuenta):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Ese código no aplica a un perfil {usuario.tipo_cuenta.value}",
        )
    marca = Sancion(
        tipo=datos.tipo,
        codigo=datos.codigo,
        descripcion=datos.descripcion,
        perfil_cliente_id=usuario.perfil_cliente_id,
        perfil_proveedor_id=usuario.perfil_proveedor_id,
        servicio_id=servicio_id,
        reclamacion_id=reclamacion_id,
    )
    session.add(marca)
    perfil = await perfil_ligado(session, usuario)
    await session.flush()
    await aplicar_efecto_marca_en_perfil(
        session,
        usuario,
        perfil,
        datos,
        servicio_id=servicio_id,
        reclamacion_id=reclamacion_id,
    )
    await session.flush()
    return marca


async def marcas_del_usuario(session: AsyncSession, usuario: Usuario) -> list[Sancion]:
    if usuario.perfil_cliente_id is not None:
        consulta = select(Sancion).where(Sancion.perfil_cliente_id == usuario.perfil_cliente_id)
    elif usuario.perfil_proveedor_id is not None:
        consulta = select(Sancion).where(Sancion.perfil_proveedor_id == usuario.perfil_proveedor_id)
    else:
        return []
    marcas = list((await session.exec(consulta)).all())
    marcas.sort(key=lambda marca: marca.creada_en or marca.id, reverse=True)
    return marcas


async def perfil_ligado(session: AsyncSession, usuario: Usuario) -> PerfilCliente | PerfilProveedor:
    if usuario.perfil_cliente_id is not None:
        perfil = await session.get(PerfilCliente, usuario.perfil_cliente_id)
    else:
        perfil = await session.get(PerfilProveedor, usuario.perfil_proveedor_id)
    if perfil is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No existe el perfil de esa cuenta")
    return perfil