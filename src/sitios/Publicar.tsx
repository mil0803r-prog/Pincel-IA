import { useState } from "react";
import { AlertTriangle, CheckCircle2, Cloud, Copy, Download, ExternalLink, Eye, EyeOff, Loader2, Rocket } from "lucide-react";
import { api, type Sitio } from "../api";
import { useCopiar, useToast } from "../components/ui";
import { descargarPaqueteSitio } from "../subida";

type Punto = { ok: boolean; texto: string; ayuda?: string };

/** Revisión rápida de lo que conviene tener antes de publicar. */
function revisar(s: Sitio): Punto[] {
  const aj = s.contenido.ajustes;
  const bl = s.contenido.bloques;
  const hero = bl.find((b) => b.tipo === "hero");
  const form = bl.some((b) => b.tipo === "formulario");
  return [
    { ok: form, texto: "Tiene un formulario para recibir pedidos o contactos", ayuda: "Agrega el bloque «Formulario de pedido»." },
    { ok: Boolean(hero?.datos.imagen) || bl.some((b) => b.tipo === "oferta" && b.datos.imagen) || bl.some((b) => b.tipo === "productos"), texto: "Tiene imágenes del producto", ayuda: "Sube una foto en la portada o en el producto." },
    { ok: Boolean(String(aj.descripcion || "").trim()), texto: "Descripción para Google y redes (SEO)", ayuda: "En Ajustes → Buscadores." },
    { ok: Boolean(String(aj.whatsapp || "").trim()), texto: "WhatsApp configurado", ayuda: "En Ajustes → Contacto: activa el botón flotante y la confirmación del pedido." },
    { ok: Boolean(String(aj.turnstile_sitekey || "").trim()), texto: "Protección contra robots (Turnstile)", ayuda: "Gratis. Crea el widget en Cloudflare y pega la Site key en Ajustes → Protección." },
    { ok: Boolean(String(aj.pixel_meta || aj.pixel_tiktok || aj.ga4 || "").trim()), texto: "Medición de anuncios (Meta, TikTok o Google)", ayuda: "Opcional, pero necesaria para optimizar campañas. En Ajustes → Medición." },
  ];
}

function Comando({ texto }: { texto: string }) {
  const copiar = useCopiar();
  return (
    <div className="se-cmd">
      <code>{texto}</code>
      <button className="icon-btn xs" onClick={() => copiar(texto)} aria-label="Copiar"><Copy size={13} /></button>
    </div>
  );
}

export default function Publicar({ sitio, onCambio }: { sitio: Sitio; onCambio: (s: Sitio) => void }) {
  const [progreso, setProgreso] = useState<string | null>(null);
  const [verSecreto, setVerSecreto] = useState(false);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [pub, setPub] = useState(sitio.publicado); // cambia al instante; si el servidor falla, vuelve atrás
  const copiar = useCopiar();
  const toast = useToast();
  const puntos = revisar(sitio);
  const faltan = puntos.filter((p) => !p.ok).length;
  const slug = sitio.slug;

  async function descargar() {
    setProgreso("Preparando…");
    try {
      const plan = await api.paqueteSitio(sitio.id);
      setAvisos(plan.avisos);
      await descargarPaqueteSitio(sitio.id, plan, (h, t) => setProgreso(`Optimizando imágenes ${h}/${t}…`));
      toast("Paquete descargado");
    } catch (e) {
      toast((e as Error).message, "error");
    } finally {
      setProgreso(null);
    }
  }

  async function alternar(publicado: boolean) {
    setPub(publicado);
    try {
      onCambio(await api.guardarSitio(sitio.id, { publicado }));
      toast(publicado ? "Publicado en Pincel" : "Despublicado");
    } catch (e) {
      setPub(!publicado);
      toast((e as Error).message, "error");
    }
  }

  return (
    <div className="se-pagina">
      <section className="glass se-tarjeta">
        <h2>Antes de publicar</h2>
        <p className="muted small">{faltan ? `${faltan} cosas recomendadas por completar.` : "Todo listo."}</p>
        <ul className="se-revision">
          {puntos.map((p) => (
            <li key={p.texto} className={p.ok ? "ok" : ""}>
              {p.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
              <span><b>{p.texto}</b>{!p.ok && p.ayuda && <small>{p.ayuda}</small>}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="glass se-tarjeta">
        <div className="row gap-12"><span className="tile-icon"><Cloud size={18} /></span><h2 style={{ margin: 0 }}>Publicar en Cloudflare</h2></div>
        <p className="muted">
          La página se sirve como archivos estáticos desde la red de Cloudflare (la más rápida) y el formulario lo recibe un Worker con Turnstile,
          que guarda los pedidos en D1 y te los muestra en tu propio panel, <code>/admin</code>. No dependes de ningún otro servidor para vender.
        </p>
        <button className="btn glow" onClick={descargar} disabled={progreso !== null}>
          {progreso ? <Loader2 size={16} className="spin" /> : <Download size={16} />} {progreso ?? "Descargar paquete para Cloudflare"}
        </button>
        {avisos.length > 0 && <div className="callout" style={{ marginTop: 12 }}><AlertTriangle size={18} /><div className="stack gap-4">{avisos.map((a) => <span key={a} className="small">{a}</span>)}</div></div>}

        <h3 className="se-paso">1. Una sola vez</h3>
        <p className="small muted">Descomprime el ZIP, abre una terminal dentro de la carpeta (necesitas Node.js 20+ y una cuenta gratis de Cloudflare):</p>
        <Comando texto="npm install && npx wrangler login" />
        <h3 className="se-paso">2. Base de datos de envíos</h3>
        <Comando texto={`npx wrangler d1 create ${slug}-envios`} />
        <p className="small muted">Pega el <code>database_id</code> que muestra en <code>wrangler.toml</code> y crea la tabla:</p>
        <Comando texto={`npx wrangler d1 execute ${slug}-envios --remote --file=schema.sql`} />
        <h3 className="se-paso">3. Clave de tu panel de pedidos</h3>
        <p className="small muted">Tus pedidos se guardan en Cloudflare y los ves en <code>tu-sitio/admin</code>. Elige una clave larga y guárdala (te la pide al ejecutar):</p>
        <Comando texto="npx wrangler secret put ADMIN_KEY" />
        <details style={{ marginTop: 10 }}>
          <summary className="small" style={{ cursor: "pointer" }}>Opcional: ver también los pedidos aquí, en Pincel IA</summary>
          <p className="small muted" style={{ margin: "8px 0" }}>Activa la línea <code>PINCEL_WEBHOOK</code> en <code>wrangler.toml</code> y guarda este secreto:</p>
          <Comando texto="npx wrangler secret put PINCEL_SECRET" />
          <div className="field" style={{ marginTop: 10 }}>
            <label>Secreto del sitio</label>
            <div className="row gap-6">
              <input className="input" readOnly type={verSecreto ? "text" : "password"} value={sitio.secreto} onFocus={(e) => e.currentTarget.select()} />
              <button className="icon-btn" onClick={() => setVerSecreto((v) => !v)} aria-label={verSecreto ? "Ocultar" : "Mostrar"}>{verSecreto ? <EyeOff size={16} /> : <Eye size={16} />}</button>
              <button className="btn sm" onClick={() => copiar(sitio.secreto, "Secreto copiado")}><Copy size={14} /> Copiar</button>
            </div>
            <span className="hint">No lo compartas ni lo pegues en el sitio: sirve para comprobar que los pedidos vienen de tu Worker.</span>
          </div>
        </details>
        <h3 className="se-paso">4. Turnstile (recomendado)</h3>
        <p className="small muted">En Cloudflare → Turnstile crea un widget con tu dominio. Pega la <b>Site key</b> en Ajustes → Protección, vuelve a descargar el paquete y guarda la clave secreta:</p>
        <Comando texto="npx wrangler secret put TURNSTILE_SECRET" />
        <h3 className="se-paso">5. Publicar</h3>
        <Comando texto="npx wrangler deploy" />
        <p className="small muted">Para usar tu dominio: Workers & Pages → {slug} → Settings → Domains & Routes → Add → Custom domain. El paquete trae un <code>LEEME.md</code> con todo el detalle.</p>
      </section>

      <section className="glass se-tarjeta">
        <div className="row gap-12"><span className="tile-icon"><Rocket size={18} /></span><h2 style={{ margin: 0 }}>Vista pública en Pincel</h2></div>
        <p className="muted small">Una dirección para compartir mientras trabajas (por ejemplo, para que un cliente la apruebe). Los formularios también funcionan. Para vender, usa Cloudflare: es más rápido y trae Turnstile.</p>
        <label className="se-check">
          <input type="checkbox" checked={pub} onChange={(e) => alternar(e.target.checked)} />
          <span><b>Publicado en Pincel</b><small>{pub ? "Cualquiera con el enlace puede verlo." : "Solo tú puedes verlo desde el editor."}</small></span>
        </label>
        {pub && (
          <div className="row gap-6" style={{ marginTop: 10 }}>
            <input className="input" readOnly value={sitio.url_publica} onFocus={(e) => e.currentTarget.select()} />
            <button className="btn sm" onClick={() => copiar(sitio.url_publica, "Enlace copiado")}><Copy size={14} /></button>
            <a className="btn sm" href={sitio.url_publica} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Abrir</a>
          </div>
        )}
      </section>
    </div>
  );
}

