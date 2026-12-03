from app.models.categorias import CATEGORIAS_SERVICIO
from app.models.enums import ETIQUETAS_SINTOMA, SintomaSolicitud

CATEGORIA_PARAGUAS = "Soporte técnico"

SINTOMA_A_CATEGORIA: dict[SintomaSolicitud, str] = {
    SintomaSolicitud.no_enciende: "Hardware",
    SintomaSolicitud.lento: "Software",
    SintomaSolicitud.sin_internet: "Redes",
    SintomaSolicitud.error_pantalla: "Software",
    SintomaSolicitud.virus: "Ciberseguridad",
    SintomaSolicitud.no_seguro: CATEGORIA_PARAGUAS,
}

EJEMPLOS_SINTOMA: dict[SintomaSolicitud, str] = {
    SintomaSolicitud.no_enciende: "No da imagen, no responde el botón o se apaga solo.",
    SintomaSolicitud.lento: "Tarda en abrir programas o se congela.",
    SintomaSolicitud.sin_internet: "No carga páginas, el Wi-Fi no aparece o el cable no da red.",
    SintomaSolicitud.error_pantalla: "Un recuadro de error, pantalla azul o la app no abre.",
    SintomaSolicitud.virus: "Aviso de amenaza, anuncios raros o archivos cifrados.",
    SintomaSolicitud.no_seguro: "Publicamos en soporte técnico y el proveedor ve que falta clasificar.",
}


def categoria_por_sintoma(sintoma: SintomaSolicitud | str | None) -> str | None:
    if sintoma is None:
        return None
    clave = SintomaSolicitud(sintoma) if not isinstance(sintoma, SintomaSolicitud) else sintoma
    return SINTOMA_A_CATEGORIA[clave]


def es_clasificacion_pendiente(sintoma: SintomaSolicitud | str | None, marcado: bool) -> bool:
    if marcado:
        return True
    return sintoma in {SintomaSolicitud.no_seguro, SintomaSolicitud.no_seguro.value}


def guia_sintomas() -> list[dict[str, str]]:
    return [
        {
            "valor": item.value,
            "etiqueta": ETIQUETAS_SINTOMA[item],
            "categoria": SINTOMA_A_CATEGORIA[item],
            "ejemplo": EJEMPLOS_SINTOMA[item],
        }
        for item in SintomaSolicitud
    ]


def categoria_conocida(nombre: str) -> bool:
    return nombre.casefold() in {item.casefold() for item in CATEGORIAS_SERVICIO}
