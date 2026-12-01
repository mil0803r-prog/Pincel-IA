import { useCallback, useEffect, useState } from "react";
import { Download, Inbox, MapPin, MessageCircle, Phone, Trash2 } from "lucide-react";
import { api, fecha, type EnvioSitio } from "../api";
import { Confirmar, Vacio, useToast } from "../components/ui";

const ETIQUETAS: Record<string, string> = { nombre: "Nombre", telefono: "Celular", correo: "Correo", ciudad: "Ciudad", direccion: "Dirección", notas: "Comentarios", oferta: "Oferta", pedido: "Pedido", total: "Total", metodo: "Pago" };

function waLink(tel: string, nombre?: string) {
  const n = tel.replace(/\D/g, "");
  return `https://wa.me/${n}?text=${encodeURIComponent(`Hola${nombre ? " " + nombre : ""}, te escribo por tu pedido.`)}`;
}

export default function Envios({ sitioId, onLeidos }: { sitioId: string; onLeidos: () => void }) {
  const [datos, setDatos] = useState<{ total: number; items: EnvioSitio[] } | null>(null);
  const [borrar, setBorrar] = useState<EnvioSitio | null>(null);
  const toast = useToast();

  const cargar = useCallback(() => api.enviosSitio(sitioId).then(setDatos).catch(() => setDatos({ total: 0, items: [] })), [sitioId]);
  useEffect(() => {
    cargar().then(() => { api.leerEnviosSitio(sitioId).then(onLeidos).catch(() => {}); });
    const t = setInterval(cargar, 20000); // llegan solos, sin recargar
    return () => clearInterval(t);
  }, [cargar, sitioId, onLeidos]);

  if (!datos) return <div className="se-pagina"><div className="skeleton" style={{ height: 180 }} /></div>;
  return (
    <div className="se-pagina">
      <div className="row between wrap gap-12">
        <div className="stack"><h2 style={{ margin: 0 }}>Contactos y pedidos</h2><span className="muted small">{datos.total} en total · se actualiza solo</span></div>
        {datos.total > 0 && <a className="btn sm" href={`/api/sitios/${sitioId}/envios.csv`}><Download size={14} /> Exportar CSV</a>}
      </div>
      {datos.items.length === 0 ? (
        <Vacio icono={<Inbox size={26} />} titulo={<>Aquí llegarán tus <em>pedidos</em></>} texto="Cuando alguien llene el formulario del sitio, lo verás aquí al instante y en la campanita." />
      ) : (
        <div className="stack gap-12">
          {datos.items.map((e) => (
            <article key={e.id} className={`glass se-envio ${e.leido ? "" : "nuevo"}`}>
              <div className="row between gap-12 wrap">
                <div className="stack gap-4">
                  <b>{e.datos.nombre || e.datos.telefono || e.datos.correo || "Contacto"}</b>
                  <span className="subtle small">{fecha(e.creado)}{e.pais ? ` · ${e.pais}` : ""}{e.origen === "cloudflare" ? " · vía Cloudflare" : ""}</span>
                </div>
                <div className="row gap-6">
                  {e.datos.telefono && <a className="btn sm" href={waLink(e.datos.telefono, e.datos.nombre)} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
                  {e.datos.telefono && <a className="btn sm" href={`tel:${e.datos.telefono.replace(/[^\d+]/g, "")}`} aria-label="Llamar"><Phone size={14} /></a>}
                  <button className="icon-btn xs" onClick={() => setBorrar(e)} aria-label="Eliminar"><Trash2 size={14} /></button>
                </div>
              </div>
              <dl className="se-datos">
                {Object.entries(ETIQUETAS).filter(([k]) => e.datos[k] && k !== "nombre").map(([k, n]) => (
                  <div key={k}><dt>{n}</dt><dd style={k === "pedido" ? { whiteSpace: "pre-line" } : undefined}>{k === "direccion" ? <><MapPin size={12} /> {e.datos[k]}</> : e.datos[k]}</dd></div>
                ))}
                {e.datos.utm_source && <div><dt>Origen</dt><dd>{e.datos.utm_source}{e.datos.utm_campaign ? ` · ${e.datos.utm_campaign}` : ""}</dd></div>}
              </dl>
            </article>
          ))}
        </div>
      )}
      {borrar && (
        <Confirmar titulo="Eliminar contacto" texto="Se borra de este panel. Si usas Cloudflare, la copia en D1 se conserva." accion="Eliminar"
          onCerrar={() => setBorrar(null)}
          onSi={async () => { await api.quitarEnvioSitio(sitioId, borrar.id); setBorrar(null); toast("Contacto eliminado"); cargar(); }} />
      )}
    </div>
  );
}
