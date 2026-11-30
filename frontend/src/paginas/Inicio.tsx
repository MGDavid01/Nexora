import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  cotizacionesSolicitud,
  historialPropio,
  listarSolicitudes,
  mercadoProveedor,
  servicioEstaActivo,
  servicioEstaCerrado,
  type HistorialItem,
  type Solicitud,
} from "../api";
import { useAdminTopbarAcciones, useAdminTopbarTitulo } from "../admin/AdminTopbar";
import { lugarDe, type Lugar } from "../herramientas";
import { useSesion } from "../sesion";
import { esPendienteInforme } from "../utilidades/formato";
import { TableroAdmin } from "./TableroAdmin";
import { BarrasInicio, DonutInicio, MesesInicio, type DatoDonut } from "./GraficasInicio";

export function Inicio() {
  const { usuario, listo } = useSesion();
  if (!listo) return <p className="ayuda">Cargando…</p>;
  if (!usuario) return <Navigate to="/" replace />;

  const lugar = lugarDe(usuario);
  const ahora = new Date();

  if (lugar === "administrador") {
    return <TableroAdmin />;
  }

  return (
    <TableroRol
      lugar={lugar}
      nombre={usuario.nombre}
      fecha={ahora}
    />
  );
}

function TableroRol({ lugar, nombre, fecha }: { lugar: Exclude<Lugar, "administrador">; nombre: string; fecha: Date }) {
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [mercado, setMercado] = useState<Solicitud[]>([]);
  const [historial, setHistorial] = useState<HistorialItem[]>([]);
  const [cotizaciones, setCotizaciones] = useState(0);

  useEffect(() => {
    async function cargar() {
      if (lugar === "cliente") {
        const sol = await listarSolicitudes();
        setSolicitudes(sol.filter((s) => s.estado === "abierta"));
        let total = 0;
        for (const s of sol.filter((x) => x.estado === "abierta")) {
          const cots = await cotizacionesSolicitud(s.id);
          total += cots.filter((c) => c.estado === "enviada").length;
        }
        setCotizaciones(total);
      } else {
        setMercado(await mercadoProveedor());
      }
      setHistorial(await historialPropio());
    }
    cargar().catch(() => undefined);
  }, [lugar]);

  const servicios = historial.filter((h) => servicioEstaActivo(h.estado));
  const abiertas = solicitudes.length;
  const mercadoCount = mercado.length;
  const activos = servicios.length;
  const cerrados = historial.filter((h) => servicioEstaCerrado(h.estado)).length;

  const porInforme = servicios.filter((s) => esPendienteInforme(s.estado)).length;

  const categorias = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const s of mercado) {
      const nombre = s.categoria || "Sin categoría";
      mapa.set(nombre, (mapa.get(nombre) ?? 0) + 1);
    }
    return [...mapa.entries()]
      .map(([etiqueta, valor]) => ({ etiqueta, valor }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 6);
  }, [mercado]);

  const porEstado = useMemo<DatoDonut[]>(() => {
    const conteo = { porCotizar: 0, pendiente: 0, enCurso: 0, informe: 0, cerrados: 0, cancelados: 0 };
    for (const h of historial) {
      const k = h.estado.toLowerCase();
      if (k === "por_cotizar") conteo.porCotizar += 1;
      else if (k === "cotizada" || k === "pendiente") conteo.pendiente += 1;
      else if (k === "en_curso") conteo.enCurso += 1;
      else if (k === "pendiente_informe" || k === "pendiente_historial") conteo.informe += 1;
      else if (k === "cerrado") conteo.cerrados += 1;
      else if (k === "cancelado") conteo.cancelados += 1;
    }
    const filas: DatoDonut[] = [
      { etiqueta: "Por cotizar", valor: conteo.porCotizar, tono: "medio" },
      { etiqueta: "Pendiente", valor: conteo.pendiente, tono: "info" },
      { etiqueta: "En curso", valor: conteo.enCurso, tono: "acento" },
      { etiqueta: "Pendiente de informe", valor: conteo.informe, tono: "alto" },
      { etiqueta: "Cerrados", valor: conteo.cerrados, tono: "ok" },
      { etiqueta: "Cancelados", valor: conteo.cancelados, tono: "critico" },
    ];
    return filas.filter((d) => d.valor > 0);
  }, [historial]);

  const tecnicos = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const h of historial) {
      if (!servicioEstaActivo(h.estado)) continue;
      const nombre = h.tecnico || "Sin asignar";
      mapa.set(nombre, (mapa.get(nombre) ?? 0) + 1);
    }
    return [...mapa.entries()]
      .map(([etiqueta, valor]) => ({ etiqueta, valor }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 6);
  }, [historial]);

  const ingresos = useMemo(() => {
    const ahora = new Date();
    const meses = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(ahora.getFullYear(), ahora.getMonth() - (5 - i), 1);
      return { etiqueta: new Intl.DateTimeFormat("es-MX", { month: "short" }).format(d), valor: 0 };
    });
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth() - 5, 1).getTime();
    for (const h of historial) {
      if (h.estado.toLowerCase() !== "cerrado" || !h.costo_mxn) continue;
      const fechaIngreso = h.informe?.fecha ?? h.creado_en;
      if (!fechaIngreso) continue;
      const d = new Date(fechaIngreso);
      if (Number.isNaN(d.getTime()) || d.getTime() < inicio) continue;
      const indice = (d.getFullYear() - ahora.getFullYear()) * 12 + d.getMonth() - ahora.getMonth() + 5;
      if (indice >= 0 && indice < 6) {
        meses[indice].valor += Number(h.costo_mxn) || 0;
      }
    }
    return meses;
  }, [historial]);

  const metricas: { etiqueta: string; valor: number; tono?: "alerta" }[] =
    lugar === "cliente"
      ? [
          { etiqueta: "Solicitudes abiertas", valor: abiertas },
          { etiqueta: "Cotizaciones por elegir", valor: cotizaciones, tono: cotizaciones > 0 ? "alerta" : undefined },
          { etiqueta: "Servicios activos", valor: activos },
          { etiqueta: "Historial", valor: cerrados },
        ]
      : [
          { etiqueta: "Mercado visible", valor: mercadoCount },
          { etiqueta: "Servicios activos", valor: activos },
          { etiqueta: "En curso", valor: servicios.filter((s) => s.estado === "en_curso").length },
          { etiqueta: "Por informe", valor: porInforme, tono: porInforme > 0 ? "alerta" : undefined },
        ];

  const enlaceRapido =
    lugar === "cliente" ? "/cliente/solicitudes" : lugar === "tecnico" ? "/proveedor/servicios" : "/proveedor/solicitudes";

  const tituloTopbar = `${saludo(fecha)}, ${nombre}`;
  useAdminTopbarTitulo(tituloTopbar);

  const accionesTopbar = useMemo(() => <p className="dash-fecha tablero-fecha">{fechaLegible(fecha)}</p>, [fecha]);
  useAdminTopbarAcciones(accionesTopbar);

  return (
    <section className="hub-page tablero">
      <div className="metricas">
        {metricas.map((m) => (
          <article key={m.etiqueta} className="metrica" data-tono={m.tono}>
            <span>{m.etiqueta}</span>
            <strong>{m.valor}</strong>
          </article>
        ))}
      </div>
      {lugar !== "cliente" ? (
        <div className="vista-inicio rol-graficas">
          <BarrasInicio
            titulo="Demanda del mercado"
            descripcion="Solicitudes abiertas por categoría"
            datos={categorias}
            vacio="No hay solicitudes abiertas en el mercado."
          />
          <DonutInicio
            titulo="Servicios por estado"
            descripcion="Carga operativa del perfil"
            datos={porEstado}
            vacio="Aún no hay servicios registrados."
          />
          <BarrasInicio
            titulo="Carga por técnico"
            descripcion="Servicios activos asignados"
            datos={tecnicos}
            vacio="No hay servicios activos asignados."
          />
          <MesesInicio
            titulo="Ingresos por mes"
            descripcion="Servicios cerrados de los últimos 6 meses"
            datos={ingresos}
            vacio="Sin cierres en los últimos 6 meses."
          />
        </div>
      ) : null}
      <p>
        <Link to={enlaceRapido}>Ir al módulo principal →</Link>
      </p>
    </section>
  );
}

function saludo(fecha: Date): string {
  const hora = fecha.getHours();
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}

function fechaLegible(fecha: Date): string {
  const texto = new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(fecha);
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}