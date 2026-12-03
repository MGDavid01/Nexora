from datetime import UTC, datetime
from uuid import UUID

from fastapi import HTTPException, status
from sqlmodel import select
from sqlmodel.ext.asyncio.session import AsyncSession

from app.models.entities import (
    CategoriaServicio,
    Cotizacion,
    Participacion,
    Servicio,
    Solicitud,
    Ubicacion,
    Usuario,
)
from app.models.enums import EstadoCotizacion, EstadoParticipacion, EstadoServicio, EstadoSolicitud, TipoCuenta
from app.schemas.auth import UbicacionIn
from app.schemas.equipos import EquipoOut
from app.schemas.solicitudes import (
    AmbitoMercado,
    MercadoSolicitudOut,
    ParticipacionOut,
    SolicitudCrearIn,
    SolicitudOut,
    UbicacionSolicitudOut,
)
from app.services.avisos_negocio import avisar_denegar, avisar_solicitud_nueva
from app.services.clasificacion import CATEGORIA_PARAGUAS, categoria_por_sintoma, es_clasificacion_pendiente
from app.services.confianza import hay_cobertura, ids_categorias_del_proveedor, proveedores_de_categoria
from app.services.equipos import (
    equipos_de_solicitud,
    liberar_de_solicitud,
    mapa_equipos_por_solicitud,
    vincular_a_solicitud,
)
from app.services.evidencias import guardar_fotos_solicitud, mapa_fotos_solicitud
from app.services.osm_ubicacion import intentar_geocodificar
from app.services.perfiles import exigir_cliente as _exigir_cliente
from app.services.perfiles import exigir_proveedor as _exigir_proveedor
from app.services.reportes import registrar_reporte
from app.services.vencimientos import vencer_aceptadas


async def _categoria_por_nombre(session: AsyncSession, nombre: str) -> CategoriaServicio | None:
    return (
        await session.exec(select(CategoriaServicio).where(CategoriaServicio.nombre.ilike(nombre)))
    ).first()


async def _categoria(session: AsyncSession, datos: SolicitudCrearIn) -> CategoriaServicio:
    pendiente = es_clasificacion_pendiente(datos.sintoma, datos.clasificacion_pendiente)
    if pendiente:
        categoria = await _categoria_por_nombre(session, CATEGORIA_PARAGUAS)
        if categoria is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="La categoría no existe",
            )
        return categoria
    sugerida = categoria_por_sintoma(datos.sintoma)
    if sugerida and datos.categoria_id is None and not (datos.categoria and datos.categoria.strip()):
        categoria = await _categoria_por_nombre(session, sugerida)
        if categoria is not None:
            return categoria
    categoria = await session.get(CategoriaServicio, datos.categoria_id) if datos.categoria_id else None
    if categoria is None and datos.categoria:
        categoria = await _categoria_por_nombre(session, datos.categoria)
    if categoria is None:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="La categoría no existe")
    return categoria


def _ubicacion(datos: UbicacionIn, solicitud_id: UUID) -> Ubicacion:
    return Ubicacion(
        calle_numero=datos.calle_numero,
        colonia=datos.colonia,
        ciudad=datos.ciudad,
        estado=datos.estado,
        codigo_postal=datos.codigo_postal,
        solicitud_id=solicitud_id,
    )


async def publicar(session: AsyncSession, usuario: Usuario, datos: SolicitudCrearIn) -> SolicitudOut:
    perfil_cliente_id = _exigir_cliente(usuario)
    categoria = await _categoria(session, datos)
    dirigida = datos.dirigida_a_perfil_proveedor_id
    if dirigida is not None:
        cerrado = next(
            (
                servicio
                for servicio in (await session.exec(select(Servicio))).all()
                if servicio.perfil_proveedor_id == dirigida
                and servicio.estado == EstadoServicio.cerrado
            ),
            None,
        )
        if cerrado is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Solo se dirige a un proveedor con un servicio cerrado previo",
            )
        solicitud_cerrada = await session.get(Solicitud, cerrado.solicitud_id)
        if solicitud_cerrada is None or solicitud_cerrada.perfil_cliente_id != perfil_cliente_id:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Ese proveedor no está en el historial de este cliente",
            )
    pendiente = es_clasificacion_pendiente(datos.sintoma, datos.clasificacion_pendiente)
    solicitud = Solicitud(
        perfil_cliente_id=perfil_cliente_id,
        categoria_id=categoria.id,
        dirigida_a_perfil_proveedor_id=dirigida,
        titulo=datos.titulo,
        descripcion=datos.descripcion,
        estado=EstadoSolicitud.abierta,
        datos_cerrados=False,
        clasificacion_pendiente=pendiente,
        sintoma=datos.sintoma.value if datos.sintoma else None,
    )
    session.add(solicitud)
    await session.flush()
    ubicacion = _ubicacion(datos.ubicacion, solicitud.id)
    session.add(ubicacion)
    await intentar_geocodificar(ubicacion)
    await session.flush()
    equipos = await vincular_a_solicitud(session, perfil_cliente_id, solicitud.id, datos.equipo_ids)
    fotos = await guardar_fotos_solicitud(session, solicitud, datos.fotos)
    cobertura = await hay_cobertura(session, categoria.id)
    await registrar_reporte(
        session,
        accion=f"solicitud:{solicitud.id}",
        metrica="publicar",
        valor="1",
        perfil_cliente_id=perfil_cliente_id,
    )
    if cobertura:
        await avisar_solicitud_nueva(
            session,
            solicitud,
            categoria=categoria.nombre,
            perfiles=await proveedores_de_categoria(session, categoria.id),
        )
    return _salida(
        solicitud,
        categoria,
        ubicacion,
        equipos,
        fotos=fotos,
        sin_cobertura=not cobertura,
    )


async def listar_propias(session: AsyncSession, usuario: Usuario) -> list[SolicitudOut]:
    perfil_cliente_id = _exigir_cliente(usuario)
    solicitudes = list((await session.exec(select(Solicitud))).all())
    categorias = {item.id: item for item in (await session.exec(select(CategoriaServicio))).all()}
    ubicaciones = {
        item.solicitud_id: item
        for item in (await session.exec(select(Ubicacion))).all()
        if item.solicitud_id is not None
    }
    equipos = await mapa_equipos_por_solicitud(session)
    fotos = await mapa_fotos_solicitud(session)
    resultado = [
        _salida(
            item,
            categorias[item.categoria_id],
            ubicaciones[item.id],
            equipos.get(item.id, []),
            fotos=fotos.get(item.id, []),
        )
        for item in solicitudes
        if item.perfil_cliente_id == perfil_cliente_id and item.id in ubicaciones and item.categoria_id in categorias
    ]
    resultado.sort(key=lambda item: (item.creado_en is not None, str(item.creado_en or ""), str(item.id)), reverse=True)
    return resultado


async def cancelar(session: AsyncSession, usuario: Usuario, solicitud_id: UUID) -> SolicitudOut:
    perfil_cliente_id = _exigir_cliente(usuario)
    solicitud = await session.get(Solicitud, solicitud_id)
    if solicitud is None or solicitud.perfil_cliente_id != perfil_cliente_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No existe esa solicitud")
    if solicitud.estado != EstadoSolicitud.abierta:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Solo se puede cancelar una solicitud abierta")

    solicitud.estado = EstadoSolicitud.cancelada
    participaciones = list((await session.exec(select(Participacion))).all())
    for participacion in participaciones:
        if participacion.solicitud_id == solicitud.id and participacion.estado in {
            EstadoParticipacion.pendiente,
            EstadoParticipacion.aceptada,
        }:
            participacion.estado = EstadoParticipacion.retirada
    cotizaciones = list((await session.exec(select(Cotizacion))).all())
    for cotizacion in cotizaciones:
        if cotizacion.solicitud_id == solicitud.id and cotizacion.estado == EstadoCotizacion.enviada:
            cotizacion.estado = EstadoCotizacion.descartada
    await liberar_de_solicitud(session, solicitud.id)
    await session.flush()
    categoria = await session.get(CategoriaServicio, solicitud.categoria_id)
    ubicacion = (
        await session.exec(select(Ubicacion).where(Ubicacion.solicitud_id == solicitud.id))
    ).first()
    if categoria is None or ubicacion is None:
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Solicitud incompleta")
    return _salida(
        solicitud,
        categoria,
        ubicacion,
        await equipos_de_solicitud(session, solicitud.id),
        fotos=(await mapa_fotos_solicitud(session)).get(solicitud.id, []),
    )


async def mercado(
    session: AsyncSession, usuario: Usuario, ambito: AmbitoMercado = "cobertura"
) -> list[MercadoSolicitudOut]:
    await vencer_aceptadas(session)
    perfil_proveedor_id = _exigir_proveedor(usuario)
    solicitudes = list((await session.exec(select(Solicitud))).all())
    categorias = {item.id: item for item in (await session.exec(select(CategoriaServicio))).all()}
    ubicaciones = {
        item.solicitud_id: item
        for item in (await session.exec(select(Ubicacion))).all()
        if item.solicitud_id is not None
    }
    participaciones = list((await session.exec(select(Participacion))).all())
    equipos = await mapa_equipos_por_solicitud(session)
    fotos = await mapa_fotos_solicitud(session)
    cubiertas = await ids_categorias_del_proveedor(session, perfil_proveedor_id)
    propias = {
        item.solicitud_id
        for item in participaciones
        if item.perfil_proveedor_id == perfil_proveedor_id
        and item.estado != EstadoParticipacion.pendiente
    }
    resultado = []
    for solicitud in solicitudes:
        if solicitud.estado != EstadoSolicitud.abierta or solicitud.id in propias:
            continue
        if solicitud.dirigida_a_perfil_proveedor_id is not None:
            if solicitud.dirigida_a_perfil_proveedor_id == perfil_proveedor_id:
                pass
            else:
                participacion_destino = next(
                    (
                        item
                        for item in participaciones
                        if item.solicitud_id == solicitud.id
                        and item.perfil_proveedor_id == solicitud.dirigida_a_perfil_proveedor_id
                    ),
                    None,
                )
                if participacion_destino is None or participacion_destino.estado in {
                    EstadoParticipacion.pendiente,
                    EstadoParticipacion.aceptada,
                    EstadoParticipacion.cotizada,
                }:
                    continue
        categoria = categorias.get(solicitud.categoria_id)
        ubicacion = ubicaciones.get(solicitud.id)
        if categoria is None or ubicacion is None:
            continue
        dirigida_aqui = solicitud.dirigida_a_perfil_proveedor_id == perfil_proveedor_id
        cubre = solicitud.categoria_id in cubiertas or dirigida_aqui
        if ambito == "cobertura" and not cubre:
            continue
        if ambito == "otras" and cubre:
            continue
        resultado.append(
            MercadoSolicitudOut(
                **_salida(
                    solicitud,
                    categoria,
                    ubicacion,
                    equipos.get(solicitud.id, []),
                    fotos=fotos.get(solicitud.id, []),
                ).model_dump(),
                cubre_categoria=cubre,
            )
        )
    resultado.sort(key=lambda item: (item.creado_en is not None, str(item.creado_en or ""), str(item.id)), reverse=True)
    return resultado


async def por_cotizar(session: AsyncSession, usuario: Usuario) -> list[MercadoSolicitudOut]:
    """Aceptadas sin cotizar (plazo 24 h) y cotizadas en espera de que el cliente elija."""
    await vencer_aceptadas(session)
    perfil_proveedor_id = _exigir_proveedor(usuario)
    solicitudes = {item.id: item for item in (await session.exec(select(Solicitud))).all()}
    categorias = {item.id: item for item in (await session.exec(select(CategoriaServicio))).all()}
    ubicaciones = {
        item.solicitud_id: item
        for item in (await session.exec(select(Ubicacion))).all()
        if item.solicitud_id is not None
    }
    enviadas = {
        item.solicitud_id: item
        for item in (await session.exec(select(Cotizacion))).all()
        if item.perfil_proveedor_id == perfil_proveedor_id and item.estado == EstadoCotizacion.enviada
    }
    equipos = await mapa_equipos_por_solicitud(session)
    fotos = await mapa_fotos_solicitud(session)
    cubiertas = await ids_categorias_del_proveedor(session, perfil_proveedor_id)
    resultado: list[MercadoSolicitudOut] = []
    for participacion in (await session.exec(select(Participacion))).all():
        if participacion.perfil_proveedor_id != perfil_proveedor_id:
            continue
        solicitud = solicitudes.get(participacion.solicitud_id)
        if solicitud is None or solicitud.estado != EstadoSolicitud.abierta:
            continue
        costo = None
        if participacion.estado == EstadoParticipacion.aceptada:
            pass
        elif participacion.estado == EstadoParticipacion.cotizada:
            cotizacion = enviadas.get(solicitud.id)
            if cotizacion is None:
                continue
            costo = cotizacion.costo_mxn
        else:
            continue
        categoria = categorias.get(solicitud.categoria_id)
        ubicacion = ubicaciones.get(solicitud.id)
        if categoria is None or ubicacion is None:
            continue
        resultado.append(
            MercadoSolicitudOut(
                **_salida(
                    solicitud,
                    categoria,
                    ubicacion,
                    equipos.get(solicitud.id, []),
                    fotos=fotos.get(solicitud.id, []),
                ).model_dump(),
                participacion_estado=participacion.estado,
                aceptada_en=participacion.aceptada_en,
                costo_mxn=costo,
                cubre_categoria=solicitud.categoria_id in cubiertas
                or solicitud.dirigida_a_perfil_proveedor_id == perfil_proveedor_id,
            )
        )
    resultado.sort(
        key=lambda item: (
            item.participacion_estado == EstadoParticipacion.aceptada,
            item.aceptada_en is not None,
            str(item.aceptada_en or ""),
        ),
        reverse=True,
    )
    return resultado


async def decidir(
    session: AsyncSession, usuario: Usuario, solicitud_id: UUID, *, aceptar: bool
) -> ParticipacionOut:
    perfil_proveedor_id = _exigir_proveedor(usuario)
    solicitud = await session.get(Solicitud, solicitud_id)
    if solicitud is None or solicitud.estado != EstadoSolicitud.abierta:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No existe una solicitud abierta")
    if solicitud.dirigida_a_perfil_proveedor_id not in (None, perfil_proveedor_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No existe esa solicitud")
    existente = next(
        (
            item
            for item in (await session.exec(select(Participacion))).all()
            if item.solicitud_id == solicitud.id and item.perfil_proveedor_id == perfil_proveedor_id
        ),
        None,
    )
    if existente is not None and existente.estado != EstadoParticipacion.pendiente:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="El proveedor ya decidió sobre esta solicitud")
    if existente is None:
        participacion = Participacion(
            solicitud_id=solicitud.id,
            perfil_proveedor_id=perfil_proveedor_id,
            estado=EstadoParticipacion.aceptada if aceptar else EstadoParticipacion.rechazada,
            aceptada_en=datetime.now(UTC) if aceptar else None,
        )
        session.add(participacion)
    else:
        participacion = existente
        participacion.estado = EstadoParticipacion.aceptada if aceptar else EstadoParticipacion.rechazada
        participacion.aceptada_en = datetime.now(UTC) if aceptar else None
    if aceptar:
        solicitud.datos_cerrados = True
    else:
        await avisar_denegar(session, solicitud, perfil_proveedor_id)
    await session.flush()
    return ParticipacionOut.model_validate(participacion, from_attributes=True)


async def retirar(session: AsyncSession, usuario: Usuario, participacion_id: UUID) -> ParticipacionOut:
    _exigir_cliente(usuario)
    participacion = await session.get(Participacion, participacion_id)
    solicitud = await session.get(Solicitud, participacion.solicitud_id) if participacion else None
    if participacion is None or solicitud is None or solicitud.perfil_cliente_id != usuario.perfil_cliente_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No existe esa participación")
    if participacion.estado != EstadoParticipacion.aceptada:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Solo se puede retirar una aceptación sin cotización")
    participacion.estado = EstadoParticipacion.retirada
    await session.flush()
    return ParticipacionOut.model_validate(participacion, from_attributes=True)


def _salida(
    solicitud: Solicitud,
    categoria: CategoriaServicio,
    ubicacion: Ubicacion,
    equipos: list[EquipoOut] | None = None,
    *,
    fotos: list | None = None,
    sin_cobertura: bool = False,
) -> SolicitudOut:
    return SolicitudOut(
        id=solicitud.id,
        titulo=solicitud.titulo,
        descripcion=solicitud.descripcion,
        categoria_id=categoria.id,
        categoria=categoria.nombre,
        estado=solicitud.estado,
        datos_cerrados=solicitud.datos_cerrados,
        creado_en=solicitud.creado_en,
        ubicacion=UbicacionSolicitudOut.model_validate(ubicacion, from_attributes=True),
        equipos=equipos or [],
        clasificacion_pendiente=bool(getattr(solicitud, "clasificacion_pendiente", False)),
        sintoma=getattr(solicitud, "sintoma", None),
        fotos=fotos or [],
        sin_cobertura=sin_cobertura,
    )
