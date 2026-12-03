import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ChevronLeftIcon } from "lucide-react";
import {
  cotizacionesSolicitud,
  elegirCotizacion,
  historialPropio,
  listarSolicitudes,
  rechazarCotizacion,
  type Cotizacion,
  type EquipoComputo,
  type HistorialItem,
  type Solicitud,
} from "../../api";
import { GaleriaFotos } from "../flujo/FotosCaso";
import { useAdminTopbarContexto } from "../../admin/AdminTopbar";
import { dineroMxn, fechaCorta, fechaDia, tituloEstado, tituloTipoInforme } from "../../utilidades/formato";
import { Pastilla } from "../../vista-lista/VistaLista";
import { Button } from "@/components/ui/button";
import { recortar, tonoEstadoServicio } from "../flujo/servicio-ui";
import { tonoEstadoEquipo, tonoEstadoSolicitud } from "./estado-tonos";
import { MapaCaso } from "../MapaCaso";
import "./detalle-solicitud-cliente.css";

const PASOS = ["publicada", "cotizaciones", "servicio", "informe", "historial"] as const;
type PasoCaso = (typeof PASOS)[number];

const NOMBRE_PASO: Record<PasoCaso, string> = {
  publicada: "Publicada",
  cotizaciones: "Cotizaciones",
  servicio: "Servicio",
  informe: "Informe",
  historial: "Historial",
};

function hayInforme(servicio: HistorialItem | null): boolean {
  return servicio?.informe != null;
}

function pasoAbierto(cotizaciones: Cotizacion[], servicio: HistorialItem | null): PasoCaso {
  if (servicio) {
    const cerrado = servicio.estado === "cerrado";
    if (hayInforme(servicio) && !cerrado) return "informe";
    if (cerrado || hayInforme(servicio)) return "historial";
    return "servicio";
  }
  if (cotizaciones.length > 0) return "cotizaciones";
  return "publicada";
}

function lineaLugar(solicitud: Solicitud): string {
  return [solicitud.ubicacion?.calle_numero, solicitud.ubicacion?.colonia, solicitud.ubicacion?.ciudad]
    .map((parte) => parte?.trim())
    .filter(Boolean)
    .join(" · ");
}

function lineaCoordenadas(solicitud: Solicitud): string | null {
  const lat = solicitud.ubicacion?.latitud;
  const lng = solicitud.ubicacion?.longitud;
  if (lat == null || lng == null || lat === "" || lng === "") return null;
  return `${lat}, ${lng}`;
}

function nombreCotizacion(c: Cotizacion): string {
  const nombre = c.proveedor?.trim();
  if (nombre) return nombre;
  return recortar(c.descripcion, 28) || "Cotización";
}

function PlanoMini({ etiqueta }: { etiqueta: string }) {
  return (
    <svg viewBox="0 0 160 160" role="img" aria-label={etiqueta}>
      <rect width="160" height="160" fill="var(--superficie-suave, #e4eef6)" />
      <path fill="none" stroke="var(--powder, #4584b6)" strokeWidth="7" d="M0 48h160M0 112h160M42 0v160M108 0v160" />
      <path fill="none" stroke="var(--cerulean, #306998)" strokeWidth="4" d="M0 78h160" />
      <rect x="18" y="18" width="38" height="22" fill="var(--borde, #d7e4ee)" />
      <rect x="54" y="58" width="44" height="16" fill="var(--borde, #d7e4ee)" />
      <rect x="118" y="88" width="28" height="36" fill="var(--borde, #d7e4ee)" />
      <circle cx="80" cy="80" r="9" fill="var(--pollen, #ffd43b)" stroke="var(--onyx, #0a0a0a)" strokeWidth="2" />
    </svg>
  );
}

export function DetalleSolicitudCliente() {
  const { solicitudId } = useParams<{ solicitudId: string }>();
  const navigate = useNavigate();
  const [solicitud, setSolicitud] = useState<Solicitud | null>(null);
  const [cotizaciones, setCotizaciones] = useState<Cotizacion[]>([]);
  const [servicio, setServicio] = useState<HistorialItem | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [abiertaId, setAbiertaId] = useState<string | null>(null);
  const pasoActualRef = useRef<HTMLLIElement | null>(null);

  const recargar = useCallback(async () => {
    if (!solicitudId) return;
    setError("");
    try {
      const [solicitudes, cots, hist] = await Promise.all([
        listarSolicitudes(),
        cotizacionesSolicitud(solicitudId),
        historialPropio(),
      ]);
      setSolicitud(solicitudes.find((s) => s.id === solicitudId) ?? null);
      setCotizaciones(cots);
      setServicio(hist.find((h) => h.solicitud_id === solicitudId) ?? null);
      setAbiertaId((actual) => {
        if (actual && cots.some((c) => c.id === actual)) return actual;
        const enviada = cots.find((c) => c.estado === "enviada");
        return enviada?.id ?? cots[0]?.id ?? null;
      });
    } catch (causa) {
      setError(causa instanceof Error ? causa.message : "No se pudo cargar la solicitud");
    } finally {
      setCargando(false);
    }
  }, [solicitudId]);

  useEffect(() => {
    void recargar();
  }, [recargar]);

  const abierto = pasoAbierto(cotizaciones, servicio);

  const volver = useMemo(
    () => (
      <>
        <Link to="/cliente/solicitudes" className="hub-volver dsc-volver-icon" aria-label="Volver a solicitudes" title="Volver a solicitudes">
          <ChevronLeftIcon size={20} strokeWidth={2.2} aria-hidden />
        </Link>
        <nav className="dsc-barra" aria-label="Etapas del caso">
          <ol className="dsc-pasos">
            {PASOS.map((paso) => {
              const actual = abierto === paso;
              return (
                <li
                  key={paso}
                  ref={actual ? pasoActualRef : undefined}
                  aria-current={actual ? "step" : undefined}
                >
                  <span className="dsc-punto" aria-hidden="true" />
                  <span className="dsc-paso-nom" id={`dsc-paso-${paso}`}>
                    {NOMBRE_PASO[paso]}
                  </span>
                </li>
              );
            })}
          </ol>
        </nav>
      </>
    ),
    [abierto],
  );
  useAdminTopbarContexto({
    volver,
    titulo: null,
  });

  const cotizacionAbierta = cotizaciones.find((c) => c.id === abiertaId) ?? null;
  const cotizacionElegible = cotizacionAbierta?.estado === "enviada" ? cotizacionAbierta : null;
  const hayEnviada = cotizaciones.some((c) => c.estado === "enviada");

  async function conAccion(accion: () => Promise<void>) {
    setOcupado(true);
    setError("");
    try {
      await accion();
    } catch (causa) {
      setError(causa instanceof Error ? causa.message : "No se pudo completar la acción");
    } finally {
      setOcupado(false);
    }
  }

  async function elegir(c: Cotizacion) {
    await conAccion(async () => {
      const flujo = await elegirCotizacion(c.id);
      navigate(`/cliente/servicios/${flujo.id}`);
    });
  }

  async function rechazar(c: Cotizacion) {
    await conAccion(async () => {
      await rechazarCotizacion(c.id);
      await recargar();
    });
  }

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    pasoActualRef.current?.scrollIntoView({
      inline: "nearest",
      block: "nearest",
      behavior: reduce ? "auto" : "smooth",
    });
  }, [abierto]);

  const equiposLista: EquipoComputo[] = solicitud?.equipos ?? [];
  const lugar = solicitud ? lineaLugar(solicitud) : "";
  const coordenadas = solicitud ? lineaCoordenadas(solicitud) : null;
  const calle = solicitud?.ubicacion?.calle_numero?.trim() || lugar || "Sin ubicación registrada";
  const metaLugar = [solicitud?.ubicacion?.colonia, solicitud?.ubicacion?.ciudad, coordenadas]
    .map((parte) => parte?.trim())
    .filter(Boolean)
    .join(" · ");

  function panelLateral(): ReactNode {
    if (!solicitud) return null;
    if (abierto === "servicio" && servicio) {
      return (
        <>
          <h2>Servicio</h2>
          <p className="dsc-ayuda">El servicio ya está en marcha.</p>
          <dl className="dsc-hechos">
            <div>
              <dt>Estado</dt>
              <dd>
                <Pastilla tono={tonoEstadoServicio(servicio.estado)}>{tituloEstado(servicio.estado)}</Pastilla>
              </dd>
            </div>
            <div>
              <dt>Proveedor</dt>
              <dd>{servicio.proveedor || "—"}</dd>
            </div>
            <div>
              <dt>Técnico</dt>
              <dd>{servicio.tecnico || "Sin asignar"}</dd>
            </div>
            <div>
              <dt>Costo</dt>
              <dd>{servicio.costo_mxn ? dineroMxn(servicio.costo_mxn) : "—"}</dd>
            </div>
          </dl>
          <p className="dsc-enlace">
            <Link to={`/cliente/servicios/${servicio.servicio_id}`}>Ver servicio</Link>
          </p>
        </>
      );
    }
    if (abierto === "informe") {
      return (
        <>
          <h2>Informe</h2>
          <p className="dsc-prosa">{servicio?.informe?.descripcion?.trim() || "Sin informe"}</p>
          {servicio?.informe?.tipo ? (
            <p className="dsc-ayuda">{tituloTipoInforme(servicio.informe.tipo)}</p>
          ) : null}
        </>
      );
    }
    if (abierto === "historial" && servicio) {
      return (
        <>
          <h2>Historial</h2>
          <dl className="dsc-hechos">
            <div>
              <dt>Costo</dt>
              <dd>{servicio.costo_mxn ? dineroMxn(servicio.costo_mxn) : "—"}</dd>
            </div>
            <div>
              <dt>Creado</dt>
              <dd>{fechaCorta(servicio.creado_en)}</dd>
            </div>
            {servicio.informe?.fecha ? (
              <div>
                <dt>Informe</dt>
                <dd>{fechaCorta(servicio.informe.fecha)}</dd>
              </div>
            ) : null}
            <div className="dsc-hecho-ancho">
              <dt>Resumen</dt>
              <dd>
                {servicio.informe?.descripcion?.trim() ? recortar(servicio.informe.descripcion, 140) : "Sin informe"}
              </dd>
            </div>
          </dl>
          <p className="dsc-enlace">
            <Link to={`/cliente/servicios/${servicio.servicio_id}`}>Ver servicio</Link>
          </p>
        </>
      );
    }

    const n = cotizaciones.length;
    return (
      <>
        <h2>{n === 0 ? "Cotizaciones" : n === 1 ? "Una cotización" : `${n} cotizaciones`}</h2>
        <p className="dsc-ayuda">
          {hayEnviada ? "Compara y elige una para arrancar." : "Todavía no hay cotizaciones enviadas."}
        </p>
        {n > 0 ? (
          <div className="dsc-lista-cots">
            {cotizaciones.map((c) => {
              const abierta = abiertaId === c.id;
              return (
                <details
                  key={c.id}
                  className="dsc-cot"
                  name="dsc-cotizacion"
                  open={abierta}
                >
                  <summary
                    onClick={(evento) => {
                      evento.preventDefault();
                      setAbiertaId((actual) => (actual === c.id ? null : c.id));
                    }}
                  >
                    <strong>{nombreCotizacion(c)}</strong>
                    <span className="dsc-precio">{dineroMxn(c.costo_mxn)}</span>
                  </summary>
                  <div className="dsc-cot-cuerpo">
                    <p>{c.descripcion}</p>
                    {c.condiciones ? <p className="dsc-ayuda">Alcance: {c.condiciones}</p> : null}
                    {c.plazo_inicio_horas || c.modalidad ? (
                      <p className="dsc-ayuda">
                        Inicio en {c.plazo_inicio_horas ?? 24} h · {c.modalidad === "remoto" ? "remoto" : "en sitio"}
                      </p>
                    ) : null}
                    <div className="nx-ficha-confianza">
                      <strong>{c.proveedor || "Proveedor"}</strong>
                      <span>
                        {c.n_calificaciones_manuales
                          ? `Promedio ${Number(c.promedio_manual).toFixed(1)} (${c.n_calificaciones_manuales} ${c.n_calificaciones_manuales === 1 ? "voto" : "votos"})`
                          : "Sin calificar"}
                      </span>
                      <span>
                        {c.servicios_cerrados_con_cliente
                          ? `${c.servicios_cerrados_con_cliente} ${c.servicios_cerrados_con_cliente === 1 ? "servicio cerrado" : "servicios cerrados"} contigo`
                          : "Aún no ha cerrado servicios contigo"}
                      </span>
                      {c.categorias && c.categorias.length > 0 ? <span>Atiende: {c.categorias.join(", ")}</span> : null}
                      {c.dirigida ? <span>Esta solicitud le fue dirigida.</span> : null}
                    </div>
                    <p className="dsc-cot-fecha">
                      {tituloEstado(c.estado)} · {fechaDia(c.creado_en)}
                    </p>
                  </div>
                </details>
              );
            })}
          </div>
        ) : null}
        {cotizacionElegible ? (
          <div className="dsc-acciones">
            <Button
              type="button"
              variant="outline"
              onClick={() => void rechazar(cotizacionElegible)}
              disabled={ocupado}
            >
              Rechazar proveedor
            </Button>
            <Button type="button" onClick={() => void elegir(cotizacionElegible)} disabled={ocupado}>
              Elegir proveedor
            </Button>
          </div>
        ) : null}
      </>
    );
  }

  if (!solicitudId) {
    return (
      <section className="hub-page vista-detalle-caso vista-detalle-solicitud">
        <p className="error">Solicitud no válida.</p>
      </section>
    );
  }

  if (cargando || !solicitud) {
    return (
      <section className="hub-page vista-detalle-caso vista-detalle-solicitud" aria-label="Solicitud">
        {error ? <p className="error dsc-error">{error}</p> : null}
        <p className="hub-vacio dsc-vacio-pagina">{cargando ? "Cargando solicitud…" : "No se encontró la solicitud."}</p>
      </section>
    );
  }

  return (
    <section className="hub-page vista-detalle-caso vista-detalle-solicitud" aria-busy={ocupado}>
      <article className="dsc-caso" aria-label={solicitud.titulo}>
        {error ? (
          <p className="error dsc-error" role="alert">
            {error}
          </p>
        ) : null}

        <section className="dsc-identidad">
          <div className="dsc-meta">
            <div className="dsc-meta-titulo">
              <h2>{solicitud.titulo}</h2>
              <Pastilla tono={tonoEstadoSolicitud(solicitud.estado)}>{tituloEstado(solicitud.estado)}</Pastilla>
            </div>
            <p className="dsc-ayuda">
              {solicitud.datos_cerrados ? "Datos cerrados" : "Datos abiertos"}
              {solicitud.categoria ? ` · categoría ${solicitud.categoria}` : null}
              {solicitud.clasificacion_pendiente ? " · clasificación pendiente" : null}
              {solicitud.creado_en ? ` · publicada el ${fechaDia(solicitud.creado_en)}` : null}
            </p>
            <h2 className="dsc-pedido-titulo">Descripción</h2>
            <p className="dsc-prosa">{solicitud.descripcion}</p>
            <GaleriaFotos fotos={solicitud.fotos} etiqueta="Fotos del problema" />
          </div>
          <div className="dsc-divisa" aria-hidden="true" />
          <div className="dsc-foto-zona">
            <figure className="dsc-foto">
              {solicitud.ubicacion?.latitud != null && solicitud.ubicacion?.longitud != null ? (
                <MapaCaso
                  ilustrativo
                  direccion={calle}
                  lat={solicitud.ubicacion.latitud}
                  lng={solicitud.ubicacion.longitud}
                />
              ) : (
                <PlanoMini etiqueta={`Plano de ${calle}`} />
              )}
              <figcaption className="sr-only">Mapa de la ubicación del servicio</figcaption>
            </figure>
            <div>
              <p className="dsc-calle">{calle}</p>
              {metaLugar ? <p className="dsc-ayuda">{metaLugar}</p> : null}
            </div>
          </div>
        </section>

        <section className="dsc-cuerpo">
          <h2>Equipos vinculados</h2>
          {equiposLista.length === 0 ? (
            <p className="dsc-ayuda">Ninguno vinculado.</p>
          ) : (
            <div className="dsc-lista">
              {equiposLista.map((eq) => (
                <div key={eq.id} className="dsc-fila-equipo">
                  <span>
                    <strong>{eq.nombre}</strong>
                    <span className="dsc-ayuda">
                      {tituloEstado(eq.estado)}
                      {eq.tipo ? ` · ${eq.tipo}` : ""}
                      {eq.marca ? ` · ${eq.marca}` : ""}
                      {eq.modelo ? ` ${eq.modelo}` : ""}
                    </span>
                  </span>
                  <Pastilla tono={tonoEstadoEquipo(eq.estado)}>Vinculado</Pastilla>
                </div>
              ))}
            </div>
          )}
        </section>

        <aside className="dsc-lateral" aria-label="Cotizaciones y avance">
          {panelLateral()}
        </aside>
      </article>
    </section>
  );
}
