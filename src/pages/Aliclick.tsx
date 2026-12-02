import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import { api, type PedidoOp, type ResumenOp } from "../api";
import { Cabecera } from "../components/ui";

const cop = (n: number) => `$${Math.round(n).toLocaleString("es-CO")} COP`;
type Pestana = "resumen" | "oficina" | "proveedores" | "novedades" | "rendimiento" | "pagos";
const COLOR: Record<PedidoOp["grupo"], string> = { entregado: "#10b981", proceso: "#a78bfa", novedad: "#f59e0b", devolucion: "#ef4444" };
const NOMBRE_GRUPO: Record<PedidoOp["grupo"], string> = { entregado: "Entregado", proceso: "En proceso", novedad: "Novedad", devolucion: "Devolución / Cancelado" };

function Kpi({ etq, valor, nota, color }: { etq: string; valor: string; nota?: string; color?: string }) {
  return (
    <div className="glass ut-kpi">
      <span className="ut-etq">{etq}</span>
      <b style={color ? { color } : undefined}>{valor}</b>
      {nota && <small>{nota}</small>}
    </div>
  );
}

function Donut({ datos }: { datos: ResumenOp["por_estado"] }) {
  const total = datos.reduce((s, d) => s + d.cantidad, 0) || 1;
  const R = 70, C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    <svg className="op-donut" viewBox="0 0 190 190" role="img" aria-label="Pedidos por estado">
      <g transform="rotate(-90 95 95)">
        {datos.map((d) => {
          const largo = (d.cantidad / total) * C;
          const el = <circle key={d.estado} cx="95" cy="95" r={R} fill="none" stroke={COLOR[d.grupo]} strokeWidth="22" strokeDasharray={`${Math.max(0, largo - 2)} ${C}`} strokeDashoffset={-acumulado}><title>{`${d.estado}: ${d.cantidad}`}</title></circle>;
          acumulado += largo;
          return el;
        })}
      </g>
    </svg>
  );
}

function Tendencia({ datos }: { datos: ResumenOp["tendencia"] }) {
  const W = 1000, H = 220, pad = 40;
  const maxP = Math.max(1, ...datos.map((d) => d.pedidos)), maxR = Math.max(1, ...datos.map((d) => d.recaudo));
  const paso = (W - pad * 2) / Math.max(1, datos.length);
  const x = (i: number) => pad + paso * i + paso / 2;
  const linea = datos.map((d, i) => `${x(i)},${H - 30 - (d.recaudo / maxR) * (H - 50)}`).join(" ");
  return (
    <svg className="op-svg" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Pedidos y recaudo por día">
      {[0, 0.5, 1].map((t) => <line key={t} x1={pad} x2={W - pad} y1={H - 30 - t * (H - 50)} y2={H - 30 - t * (H - 50)} stroke="currentColor" strokeOpacity="0.12" />)}
      {datos.map((d, i) => {
        const h = (d.pedidos / maxP) * (H - 50);
        return <rect key={d.fecha} x={x(i) - paso * 0.38} y={H - 30 - h} width={paso * 0.76} height={h} rx="3" fill="#7c3aed"><title>{`${d.fecha}: ${d.pedidos} pedidos · ${cop(d.recaudo)}`}</title></rect>;
      })}
      <polyline points={linea} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinejoin="round" />
      {datos.map((d, i) => (i % Math.ceil(datos.length / 12) === 0 ? <text key={d.fecha} x={x(i)} y={H - 10} textAnchor="middle" fontSize="11" fill="currentColor" fillOpacity="0.55">{d.fecha.slice(5)}</text> : null))}
    </svg>
  );
}

function TablaPedidos({ pedidos, plazo, vacio }: { pedidos: PedidoOp[]; plazo: number; vacio: string }) {
  if (!pedidos.length) return <p className="muted small" style={{ padding: 16 }}>{vacio}</p>;
  return (
    <div className="op-tabla">
      <table>
        <thead><tr><th>#</th><th>Estado</th><th>Proveedor</th><th>Transportadora</th><th>Guía</th><th>Cliente</th><th>Ciudad</th><th>Dirección</th><th className="n">Total</th><th className="n">Utilidad</th><th>Fecha</th></tr></thead>
        <tbody>
          {pedidos.map((p) => (
            <tr key={p.id}>
              <td className="subtle">{p.id}</td>
              <td><span className={`op-pill g-${p.grupo}`}>{p.estado}</span>{p.grupo !== "entregado" && p.dias >= plazo && <span className="op-retraso"> · {p.dias} d</span>}</td>
              <td>{p.proveedor}</td><td>{p.transportadora}</td><td className="subtle">{p.guia}</td><td>{p.cliente}</td><td>{p.ciudad}</td><td>{p.direccion}</td>
              <td className="n">{cop(p.venta)}</td><td className="n">{cop(p.utilidad)}</td><td>{p.fecha}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Resumen({ d }: { d: ResumenOp }) {
  const k = d.kpis;
  const [q, setQ] = useState("");
  const [estado, setEstado] = useState("");
  const [transp, setTransp] = useState("");
  const [retraso, setRetraso] = useState(false);
  const filtrados = useMemo(() => d.pedidos.filter((p) =>
    (!estado || p.estado === estado) && (!transp || p.transportadora === transp) && (!retraso || (p.grupo !== "entregado" && p.dias >= 3)) &&
    (!q || `${p.cliente} ${p.ciudad} ${p.direccion} ${p.guia} ${p.id}`.toLowerCase().includes(q.toLowerCase()))), [d.pedidos, q, estado, transp, retraso]);
  const maxDep = Math.max(1, ...d.por_departamento.map((x) => x.pedidos));

  return (
    <div className="ut">
      <div className="op-alertas">
        <div className="glass op-alerta ambar"><b>{d.alertas.novedades}</b><span>Novedades por resolver</span><small className="subtle">incidencias con la transportadora</small></div>
        <div className="glass op-alerta rojo"><b>{d.alertas.oficina_tarde}</b><span>En oficina pasados del plazo</span><small className="subtle">por devolverse si el cliente no pasa ({d.alertas.oficina} en oficina)</small></div>
        <div className="glass op-alerta azul"><b>{d.alertas.sin_despachar}</b><span>Sin despachar</span><small className="subtle">pendientes / en preparación</small></div>
      </div>

      <div className="op-grid5">
        <Kpi etq="Pedidos totales" valor={String(k.pedidos)} color="#8b5cf6" />
        <Kpi etq="Recaudo total" valor={cop(k.recaudo_total)} nota={`ticket prom. ${cop(k.ticket_promedio)}`} />
        <Kpi etq="Utilidad entregada" valor={cop(k.utilidad_entregada)} color="#10b981" nota={`margen ${k.margen ?? "—"}% · prom. ${cop(k.utilidad_promedio)}`} />
        <Kpi etq="Entregados" valor={`${k.entregados} · ${k.pct_entregados ?? "—"}%`} color="#10b981" nota={`${cop(k.recaudado_entregados)} recaudado`} />
        <Kpi etq="Devoluciones" valor={`${k.devoluciones} · ${k.pct_devoluciones ?? "—"}%`} color="#ef4444" nota="tasa de devolución" />
        <Kpi etq="En proceso" valor={String(k.en_proceso)} color="#8b5cf6" nota="recolectado / guía / ruta" />
        <Kpi etq="Novedades" valor={String(k.novedades)} color="#f59e0b" nota="incidencias por resolver" />
        <Kpi etq="Por cobrar" valor={cop(k.por_cobrar)} color="#8b5cf6" nota={`${k.en_transito} en tránsito (COD)`} />
        <Kpi etq="Entrega prom." valor={k.entrega_promedio === null ? "—" : `${k.entrega_promedio} días`} nota={k.entrega_maxima === null ? undefined : `máx ${k.entrega_maxima} días`} />
        <Kpi etq="Pérdida devol." valor={cop(k.perdida_devoluciones)} color="#ef4444" nota="flete de devoluciones" />
      </div>

      {d.atencion.length > 0 && (
        <div className="glass op-caja op-atencion">
          <div className="row between"><h3>⚠ Pedidos que requieren atención</h3><span className="subtle small">{d.atencion.length} pedidos</span></div>
          {d.atencion.slice(0, 6).map((p) => (
            <div key={p.id} className="op-fila">
              <span className={`op-pill g-${p.grupo}`}>{p.estado}</span>
              <b>#{p.id} · {p.cliente}</b>
              <span className="subtle small">{p.transportadora} · {p.ciudad}</span>
              <span className="subtle small">{p.guia}</span>
              <span className="op-retraso">{p.dias} d</span>
            </div>
          ))}
        </div>
      )}

      <div className="op-dos">
        <div className="glass op-caja">
          <div className="row between"><h3>🚦 Semáforo de transportadoras</h3><span className="subtle small">efectividad = entregados ÷ finalizados</span></div>
          {d.transportadoras.map((t) => (
            <div key={t.nombre} className="op-sem">
              <div className="row between">
                <div className="row gap-8"><b>{t.nombre}</b><span className={`op-pill ${t.semaforo === "Óptimo" ? "g-entregado" : t.semaforo === "Aceptable" ? "g-novedad" : "g-devolucion"}`}>{t.semaforo}</span></div>
                <b style={{ fontSize: 20, color: t.semaforo === "Óptimo" ? "#10b981" : t.semaforo === "Aceptable" ? "#f59e0b" : "#ef4444" }}>{t.efectividad === null ? "—" : `${t.efectividad}%`}</b>
              </div>
              <div className="op-barra" aria-hidden>
                <i className="c-entregado" style={{ width: `${(t.entregados / t.pedidos) * 100}%` }} /><i className="c-proceso" style={{ width: `${(t.en_proceso / t.pedidos) * 100}%` }} />
                <i className="c-novedad" style={{ width: `${(t.novedades / t.pedidos) * 100}%` }} /><i className="c-devolucion" style={{ width: `${(t.devueltos / t.pedidos) * 100}%` }} />
              </div>
              <div className="op-stats"><span>Pedidos <b>{t.pedidos}</b></span><span>Entregados <b>{t.entregados}</b></span><span>Devueltos <b>{t.devueltos}</b></span><span>Recaudo <b>{cop(t.recaudo)}</b></span><span>Utilidad <b style={{ color: "#10b981" }}>{cop(t.utilidad)}</b></span></div>
            </div>
          ))}
          <div className="op-leyenda">{(Object.keys(COLOR) as PedidoOp["grupo"][]).map((g) => <span key={g}><i className={`c-${g}`} />{NOMBRE_GRUPO[g]}</span>)}</div>
        </div>
        <div className="glass op-caja">
          <h3>📦 Pedidos por estado</h3>
          <Donut datos={d.por_estado} />
          <div className="op-estados">
            {d.por_estado.map((e) => <div key={e.estado}><span className={`op-pill g-${e.grupo}`}>{e.grupo}</span><span>{e.estado}</span><span>{e.cantidad}</span><span>{e.pct}%</span></div>)}
          </div>
        </div>
      </div>

      <div className="glass op-caja">
        <div className="row between"><h3>📈 Tendencia diaria</h3><span className="subtle small">pedidos y recaudo por día</span></div>
        <Tendencia datos={d.tendencia} />
        <div className="op-leyenda"><span><i style={{ background: "#7c3aed" }} />Pedidos</span><span><i style={{ background: "#10b981" }} />Recaudo (COP)</span></div>
      </div>

      <div className="op-dos">
        <div className="glass op-caja">
          <h3>🗺 Pedidos por departamento</h3>
          <div className="op-barras-h">{d.por_departamento.map((x) => <div key={x.departamento}><span className="ellipsis">{x.departamento}</span><i style={{ width: `${(x.pedidos / maxDep) * 100}%` }} /><b>{x.pedidos}</b></div>)}</div>
        </div>
        <div className="glass op-caja">
          <h3>🏆 Productos más vendidos</h3>
          {d.productos.map((p, i) => <div key={p.producto} className="op-fila"><span className="subtle">{i + 1}</span><span className="grow">{p.producto}</span><b>{p.unidades}</b><span className="subtle small">{p.pedidos} ped.</span></div>)}
        </div>
      </div>

      <div className="glass op-caja">
        <div className="row between"><h3>📋 Pedidos y proveedores</h3><span className="subtle small">{filtrados.length} de {d.pedidos.length}</span></div>
        <div className="op-filtros">
          <input className="input" placeholder="Buscar cliente, ciudad, dirección, guía, #id…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" />
          <select className="select" value={estado} onChange={(e) => setEstado(e.target.value)} aria-label="Estado"><option value="">Todos los estados</option>{d.por_estado.map((e) => <option key={e.estado}>{e.estado}</option>)}</select>
          <select className="select" value={transp} onChange={(e) => setTransp(e.target.value)} aria-label="Transportadora"><option value="">Todas las transportadoras</option>{d.transportadoras.map((t) => <option key={t.nombre}>{t.nombre}</option>)}</select>
          <label className="row gap-6 small"><input type="checkbox" checked={retraso} onChange={(e) => setRetraso(e.target.checked)} /> Solo con retraso</label>
        </div>
        <TablaPedidos pedidos={filtrados} plazo={3} vacio="No hay pedidos con esos filtros." />
      </div>
    </div>
  );
}

export default function Aliclick() {
  const [d, setD] = useState<ResumenOp | null>(null);
  const [error, setError] = useState("");
  const [tab, setTab] = useState<Pestana>("resumen");
  const [hace, setHace] = useState(0);

  const cargar = useCallback(() => {
    api.operacion().then((r) => { setD(r); setError(""); setHace(0); }).catch((e) => setError((e as Error).message));
  }, []);
  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 30000);
    const v = () => { if (!document.hidden) cargar(); };
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [cargar]);
  useEffect(() => { const t = setInterval(() => setHace((h) => h + 1), 1000); return () => clearInterval(t); }, []);

  const oficina = d?.pedidos.filter((p) => p.estado.toUpperCase() === "RECLAMA EN OFICINA") ?? [];
  const novedades = d?.pedidos.filter((p) => p.grupo === "novedad") ?? [];
  const entregados = d?.pedidos.filter((p) => p.grupo === "entregado") ?? [];
  const pestanas: [Pestana, string, number | null][] = [
    ["resumen", "Resumen", null], ["oficina", "Oficina", d?.alertas.oficina_tarde ?? 0], ["proveedores", "Proveedores", null],
    ["novedades", "Novedades", d?.alertas.novedades ?? 0], ["rendimiento", "Rendimiento", null], ["pagos", "Pagos", null],
  ];

  return (
    <>
      <Cabecera titulo={<>Admin Aliclick</>} subtitulo="Pedidos, transportadoras, novedades y pagos en un solo lugar">
        <span className="ut-vivo"><i /> En vivo · actualizado hace {hace < 60 ? `${hace} s` : `${Math.floor(hace / 60)} min`}</span>
      </Cabecera>
      {error && <div className="callout" style={{ marginBottom: 12 }}><AlertTriangle size={18} /><span className="small">{error}</span></div>}
      {!d && !error && <div className="loading" style={{ minHeight: 240 }}><Loader2 className="spin" size={26} /></div>}
      {d && (
        <>
          {d.es_ejemplo && <div className="callout info" style={{ marginBottom: 12 }}><AlertTriangle size={18} /><span className="small"><b>Datos de ejemplo.</b> Esta es la estructura del panel. Al conectar la API de Aliclick, aquí verás tus pedidos reales en vivo.</span></div>}
          <div className="glass op-tabs" role="tablist">
            {pestanas.map(([id, nombre, n]) => (
              <button key={id} role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
                {nombre}{n ? <span className="op-num">{n}</span> : null}
              </button>
            ))}
          </div>

          {tab === "resumen" && <Resumen d={d} />}
          {tab === "oficina" && <div className="glass op-caja"><h3>Pedidos en oficina</h3><p className="muted small">Si el cliente no los reclama en {d.plazo_oficina} días, la transportadora los devuelve.</p><TablaPedidos pedidos={oficina} plazo={d.plazo_oficina} vacio="No hay pedidos en oficina." /></div>}
          {tab === "novedades" && <div className="glass op-caja"><h3>Novedades por resolver</h3><p className="muted small">Incidencias con la transportadora: contacta al cliente o gestiona la solución.</p><TablaPedidos pedidos={novedades} plazo={3} vacio="No hay novedades. ¡Todo en orden!" /></div>}
          {tab === "proveedores" && (
            <div className="stack gap-12">
              {d.proveedores.map((p) => (
                <div key={p.proveedor} className="glass op-caja">
                  <div className="row gap-8 wrap"><h3>{p.proveedor}</h3><span className="op-pill g-proceso">{p.pedidos} pedidos</span>{p.retrasos > 0 && <span className="op-pill g-devolucion">{p.retrasos} retrasos</span>}</div>
                  <TablaPedidos pedidos={d.pedidos.filter((x) => x.proveedor === p.proveedor).slice(0, 20)} plazo={3} vacio="Sin pedidos." />
                </div>
              ))}
            </div>
          )}
          {tab === "rendimiento" && (
            <div className="stack gap-12">
              <div className="glass op-caja"><h3>Rendimiento por transportadora</h3>
                <div className="op-tabla"><table><thead><tr><th>Transportadora</th><th className="n">Pedidos</th><th className="n">Entregados</th><th className="n">Devueltos</th><th className="n">Efectividad</th><th>Semáforo</th><th className="n">Utilidad</th></tr></thead>
                  <tbody>{d.transportadoras.map((t) => <tr key={t.nombre}><td><b>{t.nombre}</b></td><td className="n">{t.pedidos}</td><td className="n">{t.entregados}</td><td className="n">{t.devueltos}</td><td className="n">{t.efectividad === null ? "—" : `${t.efectividad}%`}</td><td><span className={`op-pill ${t.semaforo === "Óptimo" ? "g-entregado" : t.semaforo === "Aceptable" ? "g-novedad" : "g-devolucion"}`}>{t.semaforo}</span></td><td className="n">{cop(t.utilidad)}</td></tr>)}</tbody></table></div>
              </div>
              <div className="glass op-caja"><h3>Pedidos por departamento</h3><div className="op-barras-h">{d.por_departamento.map((x) => <div key={x.departamento}><span className="ellipsis">{x.departamento}</span><i style={{ width: `${(x.pedidos / Math.max(1, d.por_departamento[0]?.pedidos ?? 1)) * 100}%` }} /><b>{x.pedidos}</b></div>)}</div></div>
            </div>
          )}
          {tab === "pagos" && (
            <div className="stack gap-12">
              <div className="op-grid5">
                <Kpi etq="Recaudado (entregados)" valor={cop(d.kpis.recaudado_entregados)} color="#10b981" nota={`${d.kpis.entregados} pedidos`} />
                <Kpi etq="Por cobrar" valor={cop(d.kpis.por_cobrar)} color="#8b5cf6" nota={`${d.kpis.en_transito} en tránsito (COD)`} />
                <Kpi etq="Utilidad entregada" valor={cop(d.kpis.utilidad_entregada)} color="#10b981" />
                <Kpi etq="Pérdida devoluciones" valor={cop(d.kpis.perdida_devoluciones)} color="#ef4444" nota="flete de devoluciones" />
              </div>
              <div className="glass op-caja"><h3>Pedidos entregados</h3><TablaPedidos pedidos={entregados} plazo={99} vacio="Aún no hay pedidos entregados." /></div>
            </div>
          )}
        </>
      )}
    </>
  );
}
