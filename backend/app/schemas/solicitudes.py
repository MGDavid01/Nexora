from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator, model_validator

from app.models.enums import EstadoParticipacion, EstadoSolicitud
from app.schemas.auth import UbicacionIn
from app.schemas.equipos import EquipoOut


class SolicitudCrearIn(BaseModel):
    titulo: str = Field(min_length=1)
    descripcion: str = Field(min_length=1)
    # `categoria_id` es la forma estable para la API; `categoria` permite
    # publicar usando el nombre que ya utiliza el alta de proveedores.
    categoria_id: UUID | None = None
    categoria: str | None = None
    dirigida_a_perfil_proveedor_id: UUID | None = None
    equipo_ids: list[UUID] = Field(default_factory=list)
    ubicacion: UbicacionIn

    @model_validator(mode="after")
    def _categoria_requerida(self) -> "SolicitudCrearIn":
        if self.categoria_id is None and not (self.categoria and self.categoria.strip()):
            raise ValueError("La categoría es obligatoria")
        self.titulo = self.titulo.strip()
        self.descripcion = self.descripcion.strip()
        if not self.titulo or not self.descripcion:
            raise ValueError("El título y la descripción son obligatorios")
        if self.categoria:
            self.categoria = self.categoria.strip()
        return self


class UbicacionSolicitudOut(BaseModel):
    id: UUID
    calle_numero: str
    colonia: str
    ciudad: str
    estado: str
    codigo_postal: str
    latitud: float | None = None
    longitud: float | None = None

    @field_validator("latitud", "longitud", mode="before")
    @classmethod
    def _coord(cls, value: object) -> float | None:
        if value is None or value == "":
            return None
        return float(value)


class SolicitudOut(BaseModel):
    id: UUID
    titulo: str
    descripcion: str
    categoria_id: UUID
    categoria: str
    estado: EstadoSolicitud
    datos_cerrados: bool
    creado_en: datetime | None
    ubicacion: UbicacionSolicitudOut
    equipos: list[EquipoOut] = Field(default_factory=list)


class ParticipacionOut(BaseModel):
    id: UUID
    solicitud_id: UUID
    perfil_proveedor_id: UUID
    estado: EstadoParticipacion
    aceptada_en: datetime | None


class MercadoSolicitudOut(SolicitudOut):
    """`participacion_estado` es la del perfil actual; `aceptada` = pendiente de cotizar."""

    participacion_estado: EstadoParticipacion | None = None
    aceptada_en: datetime | None = None
    costo_mxn: Decimal | None = None
