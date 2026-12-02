import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Loader2, Settings2 } from "lucide-react";
import { api, type PuntoUtilidad, type ResumenUtilidad } from "../api";
import { Cabecera, Modal, useToast } from "../components/ui";

const cop = (n: number) => `$ ${Math.round(n).toLocaleString("es-CO")} COP`;
type Metrica = "ventas" | "utilidad" | "pedidos";
const fmt = (m: Metrica, n: number) => (m === "pedidos" ? String(n) : cop(n));

function Kpi({ etq, valor, nota, tono, children }: { etq: string; valor: string; nota?: string; tono?: "bueno" | "alerta" | "malo" | "vacio"; children?: React.ReactNode }) {
  return (
    <div className={`glass ut-kpi ${tono ?? ""}`}>
      <span className="ut-etq">{etq}</span>
      <b>{valor}</b>
      {nota && <small>{nota}</small>}
      {children}
    </div>
  );
}

function Grafico({ titulo, sub, datos, metrica }: { titulo: string; sub: string; datos: PuntoUtilidad[]; metrica: Metrica }) {
  const [tabla, setTabla] = useState(false);
  const max = Math.max(1, ...datos.map((d) => d[metrica]));
  return (
    <div className="glass ut-graf">
      <div className="row between">
        <div className="stack"><b>{titulo}</b><span className="subtle small">{sub}</span></div>
        <button className="btn sm" onClick={() => setTabla((t) => !t)}>{tabla ? "Ver gráfico" : "Ver tabla"}</button>
      </div>
      {tabla ? (
        <div className="ut-tabla">
          <table>
            <thead><tr><th>Período</th><th>{metrica === "pedidos" ? "Pedidos" : metrica === "ventas" ? "Ventas" : "Utilidad"}</th></tr></thead>
            <tbody>{[...datos].reverse().map((d) => <tr key={d.etiqueta}><td>{d.etiqueta}</td><td>{fmt(metrica, d[metrica])}</td></tr>)}</tbody>
          </table>
        </div>
      ) : (
        <>
          <div className="ut-barras" role="img" aria-label={`${titulo}: ${sub}`}>
            {datos.map((d) => <i key={d.etiqueta} style={{ height: `${Math.max(1, (d[metrica] / max) * 100)}%` }} title={`${d.etiqueta}: ${fmt(metrica, d[metrica])}`} />)}
          </div>
          <div className="ut-eje"><span>{datos[0]?.etiqueta}</span><span>{datos[datos.length - 1]?.etiqueta}</span></div>
        </>
      )}
    </div>
  );
}

export default function Utilidad() {
  const [periodo, setPeriodo] = useState("mes_anterior");
  const [d, setD] = useState<ResumenUtilidad | null>(null);
  const [error, setError] = useState("");
  const [metrica, setMetrica] = useState<Metrica>("ventas");
  const [costo, setCosto] = useState<string | null>(null);
  const [hace, setHace] = useState(0);
  const toast = useToast();

  const cargar = useCallback(() => {
    api.utilidad(periodo).then((r) => { setD(r); setError(""); setHace(0); }).catch((e) => setError((e as Error).message));
  }, [periodo]);

  // en vivo: se actualiza solo cada 30 segundos, y al volver a la pestaña
  useEffect(() => {
    cargar();
    const t = setInterval(cargar, 30000);
    const v = () => { if (!document.hidden) cargar(); };
    document.addEventListener("visibilitychange", v);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", v); };
  }, [cargar]);
  useEffect(() => { const t = setInterval(() => setHace((h) => h + 1), 1000); return () => clearInterval(t); }, []);

  async function guardarCosto() {
    try {
      await api.guardarCostoDevolucion(costo ?? "");
      setCosto(null);
      toast("Costo guardado");
      cargar();
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  const k = d?.kpis;
  return (
    <>
      <Cabecera titulo={<>Utilidad</>} subtitulo="Ventas entregadas, devoluciones y utilidad de tus pedidos contra entrega">
        <span className="ut-vivo"><i /> En vivo · actualizado hace {hace < 60 ? `${hace} s` : `${Math.floor(hace / 60)} min`}</span>
      </Cabecera>

      {error && (
        <div className="callout" style={{ marginBottom: 12 }}><AlertTriangle size={18} /><span className="small">{error}</span></div>
      )}
      {!d && !error && <div className="loading" style={{ minHeight: 240 }}><Loader2 className="spin" size={26} /></div>}

      {d && k && (
        <div className="ut">
          {d.es_ejemplo && (
            <div className="callout info"><AlertTriangle size={18} />
              <span className="small"><b>Datos de ejemplo.</b> Esta es la estructura del panel. Al conectar Aliclick, aquí verás tus pedidos reales en vivo.</span>
            </div>
          )}
          <div className="ut-cab">
            <div className="glass ut-periodo">
              <div className="stack gap-4"><span className="ut-etq">Período</span><b>{d.fuente_nombre}</b></div>
              <select className="select" style={{ width: "auto" }} value={periodo} onChange={(e) => setPeriodo(e.target.value)} aria-label="Período">
                {d.periodos.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
              </select>
            </div>
            <div className="ut-hero">
              <span className="ut-etq">Utilidad de entregados · {d.fuente_nombre}</span>
              <b>{cop(k.utilidad_entregados)}</b>
              <small>lo cobrado − costo del proveedor − flete, sin descontar anuncios · {d.periodo_etiqueta}</small>
            </div>
          </div>

          <div className="ut-grid">
            <Kpi etq="Ventas entregadas" valor={cop(k.ventas_entregadas)} nota={`${k.entregados} entregadas`} />
            <Kpi etq="Ticket promedio" valor={cop(k.ticket_promedio)} nota="por pedido entregado" />
            <Kpi etq="Pedidos" valor={String(k.pedidos)} nota={`${k.en_curso} en curso`} />
            <Kpi etq="Tasa de entrega" valor={k.tasa_entrega === null ? "—" : `${k.tasa_entrega}%`} nota={`${k.devueltos} devueltos`}
              tono={k.tasa_entrega === null ? "vacio" : k.tasa_entrega >= 70 ? "bueno" : k.tasa_entrega >= 50 ? "alerta" : "malo"} />
            <Kpi etq="Cancelados" valor={String(k.cancelados)} nota="pedidos cancelados" />
            <Kpi etq="Por cobrar" valor={cop(k.por_cobrar)} nota="pedidos en curso" />
            <Kpi etq="Utilidad esperada" valor={cop(k.utilidad_esperada)} nota="de lo que va en curso (estimada)" />
            <Kpi etq="Utilidad por entregado" valor={cop(k.utilidad_por_entregado)} nota="promedio, sin anuncios" />
            <Kpi etq="Devueltos" valor={String(k.devueltos)} tono={k.devueltos ? "malo" : undefined}
              nota={k.pct_devueltos === null ? "aún no hay pedidos resueltos" : `${k.pct_devueltos}% de los que ya tuvieron resultado · ${cop(k.valor_devuelto)} en pedidos devueltos`} />
            <Kpi etq="Descuento por devoluciones" valor={k.descuento_devoluciones === null ? "—" : cop(k.descuento_devoluciones)} tono={k.descuento_devoluciones === null ? "vacio" : undefined}
              nota={k.descuento_devoluciones === null ? "el costo por devolución de esta cuenta aún no está configurado" : `${k.devueltos} devoluciones × ${cop(d.costo_devolucion ?? 0)}`}>
              <button className="btn sm" onClick={() => setCosto(String(d.costo_devolucion ?? ""))}><Settings2 size={13} /> {d.costo_devolucion === null ? "Configurar" : "Cambiar"}</button>
            </Kpi>
            <Kpi etq="Utilidad descontando devueltos" valor={k.utilidad_neta === null ? "—" : cop(k.utilidad_neta)} tono={k.utilidad_neta === null ? "vacio" : k.utilidad_neta >= 0 ? "bueno" : "malo"}
              nota={k.utilidad_neta === null ? "necesita el costo por devolución en pesos" : "utilidad de entregados − descuento por devoluciones"} />
            <Kpi etq="Valor de lo devuelto" valor={cop(k.valor_devuelto)} nota="lo que se cobraría si no se hubieran devuelto" />
          </div>

          <div className="glass ut-graf-cab">
            <span className="ut-etq">Gráficos por</span>
            <div className="tabs">
              {([["ventas", "Ventas"], ["utilidad", "Utilidad"], ["pedidos", "Pedidos"]] as const).map(([m, n]) => (
                <button key={m} className={`tab ${metrica === m ? "active" : ""}`} onClick={() => setMetrica(m)}>{n}</button>
              ))}
            </div>
          </div>
          <div className="ut-graficos">
            <Grafico titulo="Por día" sub={`${metrica === "pedidos" ? "Pedidos" : metrica === "ventas" ? "Ventas entregadas" : "Utilidad de entregados"} · últimos 30 días`} datos={d.por_dia} metrica={metrica} />
            <Grafico titulo="Por semana" sub={`${metrica === "pedidos" ? "Pedidos" : metrica === "ventas" ? "Ventas entregadas" : "Utilidad de entregados"} · últimas 12 semanas`} datos={d.por_semana} metrica={metrica} />
          </div>
        </div>
      )}

      {costo !== null && (
        <Modal titulo={<>Costo por <em>devolución</em></>} descripcion="Lo que te cuesta cada pedido devuelto (flete de devolución, empaque…), en pesos." onCerrar={() => setCosto(null)} ancho={460}
          pie={<><button className="btn" onClick={() => setCosto(null)}>Cancelar</button><button className="btn glow" onClick={guardarCosto}>Guardar</button></>}>
          <div className="field">
            <label htmlFor="ut-costo">Costo por devolución (COP)</label>
            <input id="ut-costo" className="input" inputMode="numeric" autoFocus placeholder="Ej. 18000" value={costo} onChange={(e) => setCosto(e.target.value)} onKeyDown={(e) => e.key === "Enter" && guardarCosto()} />
            <span className="hint">Déjalo vacío para quitarlo. Con este dato se calcula la utilidad descontando devueltos.</span>
          </div>
        </Modal>
      )}
    </>
  );
}
