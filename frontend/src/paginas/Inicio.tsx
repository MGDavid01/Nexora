import { useEffect, useMemo, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  historialPropio,
  mercadoProveedor,
  servicioEstaActivo,
  type HistorialItem,
  type Solicitud,
} from "../api";
import { useAdminTopbarAcciones, useAdminTopbarSubtitulo, useAdminTopbarTitulo } from "../admin/AdminTopbar";
import { lugarDe } from "../herramientas";
import { useSesion } from "../sesion";
import { esPendienteInforme, tituloEstado } from "../utilidades/formato";
import { TableroCliente } from "./cliente/TableroCliente";
import { TableroAdmin } from "./TableroAdmin";
import { BarrasInicio } from "./GraficasInicio";
import { Button } from "@/components/ui/button";

export function Inicio() {
  const { usuario, listo } = useSesion();
  if (!listo) return <p className="ayuda">Cargando…</p>;
  if (!usuario) return <Navigate to="/" replace />;

  const lugar = lugarDe(usuario);
  const ahora = new Date();

  if (lugar === "administrador") return <TableroAdmin />;
  if (lugar === "cliente") return <TableroCliente />;

  return <TableroRol lugar={lugar} nombre={usuario.nombre} fecha={ahora} />;
}

function TableroRol({ lugar, nombre, fecha }: { lugar: "administrativo" | "tecnico"; nombre: string; fecha: Date }) {
  const [mercado, setMercado] = useState<Solicitud[]>([]);
  const [historial, setHistorial] = useState<HistorialItem[]>([]);
  const [cargando, setCargando] = useState(true);

  useEffect(() => {
    async function cargar() {
      setMercado(await mercadoProveedor());
      setHistorial(await historialPropio());
    }
    cargar()
      .catch(() => undefined)
      .finally(() => setCargando(false));
  }, []);

  const servicios = historial.filter((h) => servicioEstaActivo(h.estado));
  const mercadoCount = mercado.length;
  const activos = servicios.length;
  const porInforme = servicios.filter((s) => esPendienteInforme(s.estado)).length;

  const categorias = useMemo(() => {
    const mapa = new Map<string, number>();
    for (const s of mercado) {
      const nombreCat = s.categoria || "Sin categoría";
      mapa.set(nombreCat, (mapa.get(nombreCat) ?? 0) + 1);
    }
    return [...mapa.entries()]
      .map(([etiqueta, valor]) => ({ etiqueta, valor }))
      .sort((a, b) => b.valor - a.valor)
      .slice(0, 6);
  }, [mercado]);

  const metricas: { etiqueta: string; valor: number; tono?: "alerta" }[] = [
    { etiqueta: "Mercado visible", valor: mercadoCount },
    { etiqueta: "Servicios activos", valor: activos },
    { etiqueta: "En curso", valor: servicios.filter((s) => s.estado === "en_curso").length },
    { etiqueta: "Por informe", valor: porInforme, tono: porInforme > 0 ? "alerta" : undefined },
  ];

  const enlaceRapido = lugar === "tecnico" ? "/proveedor/servicios" : "/proveedor/solicitudes";
  const etiquetaCta = lugar === "tecnico" ? "Ir a servicios" : "Ver mercado";
  const colaMercado = mercado.slice(0, 6);
  const colaInforme = historial.filter((h) => esPendienteInforme(h.estado)).slice(0, 6);

  const tituloTopbar = `${saludo(fecha)}, ${nombre}`;
  const accionesTopbar = useMemo(
    () => (
      <Button asChild size="sm">
        <Link to={enlaceRapido}>{etiquetaCta}</Link>
      </Button>
    ),
    [enlaceRapido, etiquetaCta],
  );
  useAdminTopbarTitulo(tituloTopbar);
  useAdminTopbarSubtitulo(
    lugar === "tecnico"
      ? "Cierra informes y sigue los servicios asignados."
      : "Prioriza el mercado y los servicios que esperan cotización o informe.",
  );
  useAdminTopbarAcciones(accionesTopbar);

  return (
    <section className="hub-page tablero">
      <div className="metricas">
        {metricas.map((m) => (
          <article key={m.etiqueta} className="metrica" data-tono={m.tono}>
            <span>{m.etiqueta}</span>
            <strong>{cargando ? "—" : m.valor}</strong>
          </article>
        ))}
      </div>
      <div className="tablero-cuerpo">
        <div className="tablero-columna-principal">
          <ColaOperativa
            titulo={lugar === "tecnico" ? "Servicios a la mano" : "Mercado para cotizar"}
            enlace={enlaceRapido}
            enlaceTexto={etiquetaCta}
            vacio={
              lugar === "tecnico"
                ? "No hay servicios que requieran tu acción ahora."
                : "No hay solicitudes abiertas en el mercado para tu perfil."
            }
            filas={
              lugar === "tecnico"
                ? servicios.slice(0, 6).map((h) => ({
                    key: h.servicio_id,
                    to: `/proveedor/servicios/${h.servicio_id}`,
                    titulo: h.titulo,
                    meta: [h.cliente, tituloEstado(h.estado)].filter(Boolean).join(" · "),
                  }))
                : colaMercado.map((s) => ({
                    key: s.id,
                    to: "/proveedor/solicitudes",
                    titulo: s.titulo,
                    meta: [s.categoria, s.ubicacion?.colonia].filter(Boolean).join(" · "),
                  }))
            }
          />
          <ColaOperativa
            titulo="Pendiente de informe"
            enlace="/proveedor/servicios"
            enlaceTexto="Servicios"
            vacio="Ningún servicio espera informe."
            filas={colaInforme.map((h) => ({
              key: h.servicio_id,
              to: `/proveedor/servicios/${h.servicio_id}`,
              titulo: h.titulo,
              meta: tituloEstado(h.estado),
            }))}
          />
        </div>
        <aside className="tablero-lateral">
          <BarrasInicio
            titulo="Demanda del mercado"
            descripcion="Solicitudes abiertas por categoría"
            datos={categorias}
            vacio="No hay solicitudes abiertas en el mercado."
          />
        </aside>
      </div>
    </section>
  );
}

function ColaOperativa({
  titulo,
  enlace,
  enlaceTexto,
  vacio,
  filas,
}: {
  titulo: string;
  enlace: string;
  enlaceTexto: string;
  vacio: string;
  filas: { key: string; to: string; titulo: string; meta: string }[];
}) {
  return (
    <article className="panel-dash">
      <header className="tablero-cola-cab">
        <h2>{titulo}</h2>
        <Link to={enlace}>{enlaceTexto} →</Link>
      </header>
      {filas.length === 0 ? (
        <p className="tablero-cola-vacio">{vacio}</p>
      ) : (
        <ul className="tablero-cola">
          {filas.map((fila) => (
            <li key={fila.key}>
              <Link to={fila.to}>
                <strong>{fila.titulo}</strong>
                <span>{fila.meta}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </article>
  );
}

function saludo(fecha: Date): string {
  const hora = fecha.getHours();
  if (hora < 12) return "Buenos días";
  if (hora < 19) return "Buenas tardes";
  return "Buenas noches";
}
