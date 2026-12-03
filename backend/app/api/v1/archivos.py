from fastapi import APIRouter, File, UploadFile, status

from app.api.deps import UsuarioActual
from app.schemas.evidencias import FotoOut
from app.services.clasificacion import guia_sintomas
from app.services.evidencias import subir_foto_caso

router = APIRouter(tags=["archivos"])


@router.post("/archivos", response_model=FotoOut, status_code=status.HTTP_201_CREATED)
async def subir_foto(
    usuario: UsuarioActual,
    archivo: UploadFile = File(...),
) -> FotoOut:
    _ = usuario
    contenido = await archivo.read()
    return await subir_foto_caso(contenido=contenido, nombre_archivo=archivo.filename or "foto.jpg")


@router.get("/sintomas")
async def listar_sintomas(usuario: UsuarioActual) -> list[dict[str, str]]:
    _ = usuario
    return guia_sintomas()
