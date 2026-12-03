import { type FormEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PlusIcon } from "lucide-react";
import { cn } from "cn";
import { useLocation, useNavigate } from "react-router-dom";
import {
  altaEquipo,
  cancelarSolicitud,
  historialPropio,
  listarEquipos,
  publicarSolicitud,
  listarSolicitudes,
  SINTOMAS_SOLICITUD,
  TIPOS_EQUIPO,
  type EquipoComputo,
  type FotoCaso,
  type Solicitud,
  servicioEstaCerrado,
} from "../../api";
import { SelectorFotos } from "../flujo/FotosCaso";
import { digitos, texto } from "../../validarAlta";
import { tituloEstado } from "../../utilidades/formato";
import {
  AvisoLista,
  BarraLista,
  AccionesFila,
  BotonTexto,
  CeldaFecha,
  CeldaPrincipal,
  EstadoLista,
  FiltroLista,
  FilaLista,
  ListaScroll,
  Pastilla,
  PieLista,
  TablaLista,
  VistaLista,
  type ColumnaLista,
} from "../../vista-lista/VistaLista";
import { tonoEstadoSolicitud } from "./estado-tonos";
import { MapaUbicacion, type DireccionMapa, type PuntoMapa } from "./MapaUbicacion";
import { coincideBusqueda, marcaTiempo, ordenarPor, useOrden } from "../../vista-lista/orden";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldGroup, FieldLabel, FieldLegend, FieldSet } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import "./cliente-lista.css";

const CATEGORIAS_SUGERIDAS = ["Soporte técnico", "Redes", "Software", "Hardware", "Ciberseguridad"];

const PASOS_PUBLICAR: { id: string; etiqueta: string }[] = [
  { id: "detalle", etiqueta: "Detalle" },
  { id: "equipos", etiqueta: "Equipos" },
  { id: "ubicacion", etiqueta: "Ubicación" },
];

const AYUDA_PUBLICAR = [
  "Empieza por el síntoma. Si no estás seguro, lo publicamos en soporte técnico.",
  "Vincula equipos activos o registra uno nuevo.",
  "Marca el punto en el mapa y confirma la dirección.",
];

type ProveedorRehire = { id: string; nombre: string; equipos: string[] };

type ColSolicitud = "solicitud" | "estado" | "categoria" | "creada" | "acciones";

const COLUMNAS: ColumnaLista<ColSolicitud>[] = [
  { id: "estado", etiqueta: "Estado", ancho: "13%" },
  { id: "solicitud", etiqueta: "Solicitud", ancho: "32%" },
  { id: "categoria", etiqueta: "Categoría", ancho: "16%", ocultaMovil: true },
  { id: "creada", etiqueta: "Creada", ancho: "17%", alinear: "derecha", ocultaMovil: true },
  { id: "acciones", etiqueta: "Acciones", ancho: "22%", ordenable: false },
];

export function SolicitudesCliente() {
  const navigate = useNavigate();
  const location = useLocation();
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [proveedoresCerrados, setProveedoresCerrados] = useState<ProveedorRehire[]>([]);
  const [avisoCobertura, setAvisoCobertura] = useState("");
  const rehire = (location.state ?? null) as {
    publicar?: boolean;
    dirigida?: string;
    equipos?: string[];
  } | null;
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [busqueda, setBusqueda] = useState("");
  const [filtroEstado, setFiltroEstado] = useState("todas");
  const [filtroCategoria, setFiltroCategoria] = useState("todas");
  const [publicar, setPublicar] = useState(Boolean(rehire?.publicar));
  const orden = useOrden<ColSolicitud>("creada", "desc", ["creada"]);

  const recargar = useCallback(async () => {
    try {
      const [sol, hist] = await Promise.all([listarSolicitudes(), historialPropio()]);
      setSolicitudes(sol);
      const vistos = new Set<string>();
      const recontratacion: ProveedorRehire[] = [];
      for (const h of hist) {
        if (!servicioEstaCerrado(h.estado) || !h.perfil_proveedor_id) continue;
        if (vistos.has(h.perfil_proveedor_id)) continue;
        vistos.add(h.perfil_proveedor_id);
        recontratacion.push({
          id: h.perfil_proveedor_id,
          nombre: h.proveedor?.trim() || h.titulo,
          equipos: (h.equipos ?? []).filter((eq) => eq.estado === "activo").map((eq) => eq.id),
        });
      }
      setProveedoresCerrados(recontratacion);
      setError("");
    } catch (causa) {
      setError(causa instanceof Error ? causa.message : "No se pudo cargar");
    }
  }, []);

  useEffect(() => {
    void recargar().finally(() => setCargando(false));
  }, [recargar]);

  const opcionesEstado = useMemo(
    () => opcionesConPresentes(solicitudes.map((s) => s.estado), filtroEstado, tituloEstado),
    [solicitudes, filtroEstado],
  );
  const opcionesCategoria = useMemo(
    () => opcionesConPresentes(solicitudes.map((s) => s.categoria), filtroCategoria),
    [solicitudes, filtroCategoria],
  );

  const visibles = useMemo(
    () =>
      ordenarPor(
        solicitudes.filter(
          (s) =>
            (filtroEstado === "todas" || s.estado === filtroEstado) &&
            (filtroCategoria === "todas" || s.categoria === filtroCategoria) &&
            coincideBusqueda(busqueda, s.titulo, s.descripcion, s.categoria),
        ),
        orden,
        {
          solicitud: (s) => s.titulo,
          estado: (s) => s.estado,
          categoria: (s) => s.categoria,
          creada: (s) => marcaTiempo(s.creado_en),
          acciones: () => null,
        },
      ),
    [solicitudes, filtroEstado, filtroCategoria, busqueda, orden],
  );

  const acciones = useMemo(
    () => (
      <Button type="button" size="sm" onClick={() => setPublicar(true)}>
        <PlusIcon data-icon="inline-start" />
        Publicar solicitud
      </Button>
    ),
    [],
  );

  function restablecer() {
    setBusqueda("");
    setFiltroEstado("todas");
    setFiltroCategoria("todas");
  }

  return (
    <>
      <VistaLista
        titulo="Solicitudes"
        descripcion="Publica el soporte que necesitas y elige entre las cotizaciones enviadas."
        acciones={acciones}
      >
        {avisoCobertura ? <AvisoLista tono="info">{avisoCobertura}</AvisoLista> : null}
        <BarraLista
          busqueda={busqueda}
          onBusqueda={setBusqueda}
          placeholder="Buscar título, descripción o categoría"
          onActualizar={recargar}
        >
          <FiltroLista
            id="filtro-estado-solicitudes"
            etiqueta="Estado"
            valor={filtroEstado}
            opciones={opcionesEstado}
            onCambio={setFiltroEstado}
          />
          <FiltroLista
            id="filtro-categoria-solicitudes"
            etiqueta="Categoría"
            valor={filtroCategoria}
            opciones={opcionesCategoria}
            onCambio={setFiltroCategoria}
            ancho="9rem"
          />
        </BarraLista>
        {error ? <AvisoLista tono="error">{error}</AvisoLista> : null}
        <ListaScroll>
          {cargando ? (
            <EstadoLista variante="carga">Cargando solicitudes</EstadoLista>
          ) : visibles.length === 0 ? (
            solicitudes.length === 0 ? (
              <EstadoLista
                variante="vacio"
                titulo="Aún no tienes solicitudes"
                accion={
                  <Button type="button" size="sm" onClick={() => setPublicar(true)}>
                    <PlusIcon data-icon="inline-start" />
                    Publicar solicitud
                  </Button>
                }
              >
                Publica el soporte que necesitas para recibir cotizaciones.
              </EstadoLista>
            ) : (
              <EstadoLista variante="filtro" titulo="Nada coincide" onRestablecer={restablecer}>
                {busqueda.trim()
                  ? `Ninguna solicitud coincide con «${busqueda.trim()}».`
                  : "Ninguna solicitud está en este filtro."}
              </EstadoLista>
            )
          ) : (
            <TablaLista columnas={COLUMNAS} orden={orden}>
              {visibles.map((s) => {
                const abierta = s.estado === "abierta";
                return (
                  <FilaLista key={s.id} onAbrir={() => navigate(`/cliente/solicitudes/${s.id}`)}>
                    <td>
                      <Pastilla tono={tonoEstadoSolicitud(s.estado)}>{tituloEstado(s.estado)}</Pastilla>
                    </td>
                    <td>
                      <CeldaPrincipal
                        titulo={s.titulo}
                        meta={
                          s.equipos && s.equipos.length > 0
                            ? `${recortar(s.descripcion)} · ${s.equipos.map((eq) => eq.nombre).join(", ")}`
                            : recortar(s.descripcion)
                        }
                      />
                    </td>
                    <td className="vl-col-movil-oculta">{s.categoria}</td>
                    <td className="vl-derecha vl-col-movil-oculta"><CeldaFecha iso={s.creado_en} /></td>
                    <td className="vl-col-acciones">
                      {abierta ? (
                        <AccionesFila>
                          <BotonTexto onClick={() => navigate(`/cliente/solicitudes/${s.id}`)}>Cotizaciones</BotonTexto>
                          <BotonTexto
                            peligro
                            onClick={() => {
                              void (async () => {
                                if (!window.confirm("¿Cancelar esta solicitud?")) return;
                                try {
                                  await cancelarSolicitud(s.id);
                                  await recargar();
                                } catch (causa) {
                                  setError(causa instanceof Error ? causa.message : "No se pudo cancelar");
                                }
                              })();
                            }}
                          >
                            Cancelar
                          </BotonTexto>
                        </AccionesFila>
                      ) : null}
                    </td>
                  </FilaLista>
                );
              })}
            </TablaLista>
          )}
        </ListaScroll>
        {!cargando && solicitudes.length > 0 ? <PieLista>{visibles.length} en esta vista</PieLista> : null}
      </VistaLista>

      <PublicarSolicitudDialog
        abierto={publicar}
        proveedores={proveedoresCerrados}
        inicialDirigida={rehire?.dirigida ?? ""}
        inicialEquipos={rehire?.equipos ?? []}
        onCerrar={() => setPublicar(false)}
        onPublicada={async (salida) => {
          setPublicar(false);
          if (salida.sin_cobertura) {
            setAvisoCobertura(
              `Se publicó, pero no hay proveedores de ${salida.categoria} dados de alta. Nexora ya lo registró; el admin ve la cobertura.`,
            );
          } else {
            setAvisoCobertura("");
          }
          await recargar();
        }}
      />
    </>
  );
}

function PublicarSolicitudDialog({
  abierto,
  proveedores,
  inicialDirigida,
  inicialEquipos,
  onCerrar,
  onPublicada,
}: {
  abierto: boolean;
  proveedores: ProveedorRehire[];
  inicialDirigida: string;
  inicialEquipos: string[];
  onCerrar: () => void;
  onPublicada: (salida: Solicitud) => Promise<void>;
}) {
  const [error, setError] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [paso, setPaso] = useState(0);
  const formRef = useRef<HTMLFormElement>(null);
  const [dirigida, setDirigida] = useState("");
  const [calle, setCalle] = useState("");
  const [colonia, setColonia] = useState("");
  const [ciudad, setCiudad] = useState("Tijuana");
  const [estado, setEstado] = useState("Baja California");
  const [cp, setCp] = useState("");
  const [activos, setActivos] = useState<EquipoComputo[]>([]);
  const [elegidos, setElegidos] = useState<string[]>([]);
  const [nombreNuevo, setNombreNuevo] = useState("");
  const [tipoNuevo, setTipoNuevo] = useState("laptop");
  const [marcaNueva, setMarcaNueva] = useState("");
  const [modeloNuevo, setModeloNuevo] = useState("");
  const [registrando, setRegistrando] = useState(false);
  const [sintoma, setSintoma] = useState("");
  const [categoria, setCategoria] = useState("");
  const [fotos, setFotos] = useState<FotoCaso[]>([]);

  useEffect(() => {
    if (!abierto) {
      setError("");
      setEnviando(false);
      setPaso(0);
      setDirigida("");
      setCalle("");
      setColonia("");
      setCiudad("Tijuana");
      setEstado("Baja California");
      setCp("");
      setActivos([]);
      setElegidos([]);
      setNombreNuevo("");
      setTipoNuevo("laptop");
      setMarcaNueva("");
      setModeloNuevo("");
      setRegistrando(false);
      setSintoma("");
      setCategoria("");
      setFotos([]);
      return;
    }
    setDirigida(inicialDirigida);
    setElegidos(inicialEquipos);
    void listarEquipos({ soloActivos: true })
      .then(setActivos)
      .catch((causa) => {
        setError(causa instanceof Error ? causa.message : "No se pudieron cargar los equipos");
      });
  }, [abierto, inicialDirigida, inicialEquipos]);

  function aplicarDireccion(_punto: PuntoMapa, direccion: DireccionMapa | null) {
    if (!direccion) return;
    setCalle(direccion.calle);
    setColonia(direccion.colonia);
    setCiudad(direccion.ciudad || "Tijuana");
    setEstado(direccion.estado || "Baja California");
    setCp(direccion.cp.replace(/\D/g, "").slice(0, 5));
  }

  function onSiguiente() {
    if (!formRef.current) return;
    const msg = errorPasoPublicar(paso, formRef.current);
    if (msg) {
      setError(msg);
      return;
    }
    setError("");
    setPaso((actual) => Math.min(actual + 1, PASOS_PUBLICAR.length - 1));
  }

  async function onSubmit(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (paso < PASOS_PUBLICAR.length - 1) {
      onSiguiente();
      return;
    }
    const msg = errorPasoPublicar(paso, evento.currentTarget);
    if (msg) {
      setError(msg);
      return;
    }
    setError("");
    const fd = new FormData(evento.currentTarget);
    const guia = SINTOMAS_SOLICITUD.find((item) => item.valor === sintoma);
    const categoriaFinal = categoria || guia?.categoria || "";
    if (!sintoma) {
      setError("Elige qué te está pasando. Si no sabes, marca «No estoy seguro».");
      return;
    }
    setEnviando(true);
    try {
      const salida = await publicarSolicitud({
        titulo: texto(fd.get("titulo")),
        descripcion: texto(fd.get("descripcion")),
        categoria: categoriaFinal,
        sintoma,
        clasificacion_pendiente: sintoma === "no_seguro",
        dirigida_a_perfil_proveedor_id: dirigida || undefined,
        equipo_ids: elegidos,
        fotos,
        ubicacion: {
          calle_numero: texto(fd.get("calle_numero")),
          colonia: texto(fd.get("colonia")),
          ciudad: texto(fd.get("ciudad")),
          estado: texto(fd.get("estado")),
          codigo_postal: digitos(fd.get("codigo_postal")),
        },
      });
      await onPublicada(salida);
    } catch (causa) {
      setError(causa instanceof Error ? causa.message : "No se pudo publicar");
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Dialog open={abierto} onOpenChange={(siguiente) => (!siguiente ? onCerrar() : undefined)}>
      <DialogContent
        className="flex max-h-[min(860px,calc(100svh-2rem))] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-xl"
        showCloseButton
      >
        <DialogHeader className="gap-1 border-b px-6 py-5">
          <DialogTitle>Nueva solicitud</DialogTitle>
          <DialogDescription>{AYUDA_PUBLICAR[paso]}</DialogDescription>
          <IndicadorPasosPublicar pasos={PASOS_PUBLICAR} actual={paso} />
        </DialogHeader>
        <form
          ref={formRef}
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onSubmit={(e) => void onSubmit(e)}
        >
          <div className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
            <FieldGroup>
              <SeccionPublicar visible={paso === 0}>
              <Field>
                <FieldLabel htmlFor="sol-titulo">Título</FieldLabel>
                <Input id="sol-titulo" name="titulo" maxLength={120} />
              </Field>
              <Field>
                <FieldLabel htmlFor="sol-descripcion">Descripción</FieldLabel>
                <Textarea id="sol-descripcion" name="descripcion" rows={4} />
              </Field>
              <FieldSet>
                <FieldLegend>¿Qué está pasando?</FieldLegend>
                <div className="nx-sintomas">
                  {SINTOMAS_SOLICITUD.map((item) => (
                    <label key={item.valor} className="nx-sintoma" data-on={sintoma === item.valor ? "true" : "false"}>
                      <input
                        type="radio"
                        name="sintoma"
                        value={item.valor}
                        checked={sintoma === item.valor}
                        onChange={() => {
                          setSintoma(item.valor);
                          setCategoria(item.categoria);
                        }}
                      />
                      <span>
                        <strong>{item.etiqueta}</strong>
                        <span>{item.ejemplo}</span>
                      </span>
                    </label>
                  ))}
                </div>
              </FieldSet>
              {sintoma ? (
                <Field>
                  <FieldLabel htmlFor="sol-categoria">Categoría sugerida</FieldLabel>
                  <Select
                    value={categoria || "__vacia"}
                    onValueChange={(v) => setCategoria(v === "__vacia" ? "" : v)}
                    disabled={sintoma === "no_seguro"}
                  >
                    <SelectTrigger id="sol-categoria" className="w-full">
                      <SelectValue placeholder="Elige o corrige" />
                    </SelectTrigger>
                    <SelectContent>
                      {CATEGORIAS_SUGERIDAS.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {sintoma === "no_seguro" ? (
                    <p className="ayuda">Queda en Soporte técnico y el proveedor ve que la clasificación está pendiente.</p>
                  ) : (
                    <p className="ayuda">Puedes corregirla si el síntoma no encaja.</p>
                  )}
                </Field>
              ) : null}
              <SelectorFotos fotos={fotos} onCambio={setFotos} etiqueta="Fotos del problema (hasta 3)" />
              {proveedores.length > 0 ? (
                <Field>
                  <FieldLabel htmlFor="sol-dirigida">Solicitar para (opcional)</FieldLabel>
                  <Select value={dirigida || "__abierto"} onValueChange={(v) => setDirigida(v === "__abierto" ? "" : v)}>
                    <SelectTrigger id="sol-dirigida" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="__abierto">Mercado abierto</SelectItem>
                      {proveedores.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.nombre}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              ) : null}
              </SeccionPublicar>
              <SeccionPublicar visible={paso === 1}>
              <FieldSet>
                <FieldLegend>Equipos a vincular</FieldLegend>
                <p className="ayuda">
                  Si hay equipos en el padrón, marca cuáles entran. Al publicar pasan a en mantenimiento.
                </p>
                {activos.length === 0 ? (
                  <p className="ayuda">Aún no hay equipos activos. Registra uno abajo y márcalo.</p>
                ) : (
                  <ul className="cl-equipos-vincular">
                    {activos.map((eq) => {
                      const marcado = elegidos.includes(eq.id);
                      const tipo = TIPOS_EQUIPO.find((t) => t.valor === eq.tipo)?.etiqueta ?? eq.tipo;
                      return (
                        <li key={eq.id}>
                          <label className="cl-equipo-opcion">
                            <Checkbox
                              checked={marcado}
                              onCheckedChange={(valor) => {
                                const on = valor === true;
                                setElegidos((prev) =>
                                  on ? [...prev, eq.id] : prev.filter((id) => id !== eq.id),
                                );
                              }}
                            />
                            <span>
                              {eq.nombre}
                              {tipo ? ` · ${tipo}` : ""}
                              {eq.marca ? ` · ${eq.marca}` : ""}
                              {eq.modelo ? ` ${eq.modelo}` : ""}
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <Field>
                  <FieldLabel htmlFor="sol-nuevo-equipo">Registrar equipo (nace activo)</FieldLabel>
                  <div className="cl-alta-equipo-inline">
                    <Input
                      id="sol-nuevo-equipo"
                      value={nombreNuevo}
                      onChange={(e) => setNombreNuevo(e.target.value)}
                      maxLength={120}
                      placeholder="Ej. Laptop del almacén"
                      autoComplete="off"
                    />
                    <Select value={tipoNuevo} onValueChange={setTipoNuevo}>
                      <SelectTrigger className="w-[9rem]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TIPOS_EQUIPO.map((t) => (
                          <SelectItem key={t.valor} value={t.valor}>
                            {t.etiqueta}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={registrando || !nombreNuevo.trim()}
                      onClick={() => {
                        void (async () => {
                          const nombre = nombreNuevo.trim();
                          if (!nombre) return;
                          setRegistrando(true);
                          setError("");
                          try {
                            const creado = await altaEquipo({
                              nombre,
                              tipo: tipoNuevo,
                              marca: marcaNueva.trim() || null,
                              modelo: modeloNuevo.trim() || null,
                            });
                            setActivos((prev) =>
                              [...prev, creado].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
                            );
                            setElegidos((prev) => [...prev, creado.id]);
                            setNombreNuevo("");
                            setMarcaNueva("");
                            setModeloNuevo("");
                          } catch (causa) {
                            setError(causa instanceof Error ? causa.message : "No se pudo registrar el equipo");
                          } finally {
                            setRegistrando(false);
                          }
                        })();
                      }}
                    >
                      {registrando ? "Registrando…" : "Registrar"}
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <Input
                      value={marcaNueva}
                      onChange={(e) => setMarcaNueva(e.target.value)}
                      placeholder="Marca (opcional)"
                      maxLength={80}
                    />
                    <Input
                      value={modeloNuevo}
                      onChange={(e) => setModeloNuevo(e.target.value)}
                      placeholder="Modelo (opcional)"
                      maxLength={80}
                    />
                  </div>
                </Field>
              </FieldSet>
              </SeccionPublicar>
              <SeccionPublicar visible={paso === 2}>
              <FieldSet>
                <FieldLegend>Ubicación del servicio</FieldLegend>
                <Field>
                  <FieldLabel>Ubicación en el mapa</FieldLabel>
                  <MapaUbicacion activo={paso === 2} onSeleccionar={aplicarDireccion} />
                  <p className="ayuda">
                    Toca cualquier punto o usa “Mi ubicación”. Puedes arrastrar el pin; la dirección se autocompleta y
                    puedes ajustarla.
                  </p>
                </Field>
                <Field>
                  <FieldLabel htmlFor="sol-calle">Calle y número</FieldLabel>
                  <Input
                    id="sol-calle"
                    name="calle_numero"
                    autoComplete="off"
                    value={calle}
                    onChange={(e) => setCalle(e.target.value)}
                  />
                </Field>
                <Field>
                  <FieldLabel htmlFor="sol-colonia">Colonia</FieldLabel>
                  <Input
                    id="sol-colonia"
                    name="colonia"
                    autoComplete="off"
                    value={colonia}
                    onChange={(e) => setColonia(e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="sol-ciudad">Ciudad</FieldLabel>
                    <Input
                      id="sol-ciudad"
                      name="ciudad"
                      autoComplete="off"
                      value={ciudad}
                      onChange={(e) => setCiudad(e.target.value)}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="sol-estado">Estado</FieldLabel>
                    <Input
                      id="sol-estado"
                      name="estado"
                      autoComplete="off"
                      value={estado}
                      onChange={(e) => setEstado(e.target.value)}
                    />
                  </Field>
                </div>
                <Field>
                  <FieldLabel htmlFor="sol-cp">Código postal</FieldLabel>
                  <Input
                    id="sol-cp"
                    name="codigo_postal"
                    inputMode="numeric"
                    maxLength={5}
                    placeholder="22000"
                    autoComplete="off"
                    value={cp}
                    onChange={(e) => setCp(e.target.value.replace(/\D/g, "").slice(0, 5))}
                  />
                </Field>
              </FieldSet>
              </SeccionPublicar>
              {error ? (
                <Alert variant="destructive">
                  <AlertDescription>{error}</AlertDescription>
                </Alert>
              ) : null}
            </FieldGroup>
          </div>
          <DialogFooter>
            {paso > 0 ? (
              <Button type="button" variant="ghost" onClick={() => setPaso((actual) => actual - 1)} disabled={enviando}>
                Atrás
              </Button>
            ) : (
              <Button type="button" variant="ghost" onClick={onCerrar} disabled={enviando}>
                Cancelar
              </Button>
            )}
            {paso < PASOS_PUBLICAR.length - 1 ? (
              <Button type="button" onClick={onSiguiente}>
                Siguiente
              </Button>
            ) : (
              <Button type="submit" disabled={enviando}>
                {enviando ? "Publicando…" : "Publicar"}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function IndicadorPasosPublicar({
  pasos,
  actual,
}: {
  pasos: { id: string; etiqueta: string }[];
  actual: number;
}) {
  return (
    <ol className="mt-3 flex items-center gap-2" aria-label="Pasos de la publicación">
      {pasos.map((paso, indice) => {
        const hecho = indice < actual;
        const activo = indice === actual;
        return (
          <li
            key={paso.id}
            className="flex min-w-0 flex-1 items-center gap-2"
            aria-current={activo ? "step" : undefined}
          >
            <span
              className={cn(
                "flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-medium",
                activo && "bg-primary text-primary-foreground",
                hecho && "bg-primary/15 text-primary",
                !activo && !hecho && "bg-muted text-muted-foreground",
              )}
            >
              {indice + 1}
            </span>
            <span className={cn("truncate text-xs font-medium", activo ? "text-foreground" : "text-muted-foreground")}>
              {paso.etiqueta}
            </span>
            {indice < pasos.length - 1 ? <span className="h-px min-w-4 flex-1 bg-border" aria-hidden /> : null}
          </li>
        );
      })}
    </ol>
  );
}

function SeccionPublicar({ visible, children }: { visible: boolean; children: ReactNode }) {
  return (
    <div hidden={!visible} className={visible ? "flex flex-col gap-4" : undefined}>
      {children}
    </div>
  );
}

function errorPasoPublicar(paso: number, formulario: HTMLFormElement): string {
  const fd = new FormData(formulario);
  if (paso === 0) {
    if (!texto(fd.get("titulo"))) return "Escribe un título";
    if (!texto(fd.get("descripcion"))) return "Escribe una descripción";
    if (!texto(fd.get("sintoma"))) return "Elige qué te está pasando. Si no sabes, marca «No estoy seguro».";
  }
  if (paso === 2) {
    if (!texto(fd.get("calle_numero"))) return "Falta la calle y el número";
    if (!texto(fd.get("colonia"))) return "Falta la colonia";
    if (!texto(fd.get("ciudad"))) return "Falta la ciudad";
    if (!texto(fd.get("estado"))) return "Falta el estado";
    if (digitos(fd.get("codigo_postal")).length !== 5) return "El código postal debe tener 5 dígitos";
  }
  return "";
}

function opcionesConPresentes(
  valores: string[],
  actual: string,
  etiqueta: (valor: string) => string = (v) => v,
): { valor: string; etiqueta: string }[] {
  const presentes = [...new Set(valores.filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  if (actual !== "todas" && !presentes.includes(actual)) presentes.unshift(actual);
  return [{ valor: "todas", etiqueta: "Todas" }, ...presentes.map((v) => ({ valor: v, etiqueta: etiqueta(v) }))];
}

function recortar(texto: string, max = 90): string {
  const t = texto.trim().replace(/\s+/g, " ");
  if (t.length <= max) return t;
  return `${t.slice(0, max).trimEnd()}…`;
}
