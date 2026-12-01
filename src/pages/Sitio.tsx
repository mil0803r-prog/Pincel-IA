import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowDown, ArrowLeft, ArrowUp, Check, ChevronRight, Copy, Eye, Inbox, Loader2, Monitor, Palette, PanelLeft, Plus, Rocket, Settings2,
  Smartphone, Trash2, Wand2,
} from "lucide-react";
import { api, type Bloque, type ContenidoSitio, type Sitio } from "../api";
import { Confirmar, Modal, useToast } from "../components/ui";
import { Fondo } from "../components/Layout";
import { BLOQUES, FUENTES_SITIO, ORDEN_BLOQUES, nuevoBloque, resumenBloque, uid } from "../sitios/bloques";
import { FormCampos } from "../sitios/Campos";
import Publicar from "../sitios/Publicar";
import Envios from "../sitios/Envios";
import type { Campo } from "../sitios/bloques";

type Tab = "diseno" | "ajustes" | "publicar" | "envios";
type Panel = { v: "lista" } | { v: "bloque"; id: string } | { v: "tema" };

const AJUSTES: { titulo: string; campos: Campo[] }[] = [
  {
    titulo: "Buscadores y redes",
    campos: [
      { k: "titulo_seo", t: "texto", etiqueta: "Título de la pestaña", ayuda: "Hasta 70 caracteres; es lo que se ve en Google." },
      { k: "descripcion", t: "largo", etiqueta: "Descripción", ayuda: "Hasta 180 caracteres." },
      { k: "og_imagen", t: "imagen", etiqueta: "Imagen al compartir", ayuda: "Se ve cuando compartes el enlace en WhatsApp o Facebook." },
      { k: "indexar", t: "bool", etiqueta: "Aparecer en Google", ayuda: "Desactívalo si es una página solo para tus anuncios." },
    ],
  },
  {
    titulo: "Tienda",
    campos: [
      { k: "carrito", t: "bool", etiqueta: "Activar carrito de compras", ayuda: "Con un bloque «Catálogo de productos»: los clientes agregan varios productos, ven el total y confirman el pedido. Los precios deben tener números (ej. $ 49.900)." },
      { k: "pago_contra_entrega", t: "bool", etiqueta: "Ofrecer pago contra entrega", ayuda: "El cliente paga en efectivo al recibir." },
      { k: "pago_anticipado", t: "bool", etiqueta: "Ofrecer pago anticipado", ayuda: "El cliente elige al pedir. Si activas los dos, escoge entre ambos." },
      { k: "pago_instrucciones", t: "largo", etiqueta: "Instrucciones del pago anticipado", ph: "Nequi 300 123 4567 a nombre de… Envía el comprobante por WhatsApp.", ayuda: "Se muestran al cliente después de pedir (máx. 300 caracteres)." },
      { k: "pago_enlace", t: "enlace", etiqueta: "Enlace de pago (opcional)", ayuda: "Un link de pago de Wompi, Mercado Pago, PayU, Stripe u otra pasarela. Aparece como botón «Pagar ahora»." },
      { k: "carrito_pago", t: "texto", etiqueta: "Nota de pago del carrito", ph: "Pago contra entrega: pagas cuando recibes." },
      { k: "carrito_exito", t: "largo", etiqueta: "Mensaje tras confirmar el pedido" },
    ],
  },
  {
    titulo: "Contacto",
    campos: [
      { k: "whatsapp", t: "texto", etiqueta: "WhatsApp del negocio", ph: "+57 300 123 4567", ayuda: "Con código de país. Activa el botón flotante." },
      { k: "whatsapp_mensaje", t: "texto", etiqueta: "Mensaje inicial del botón" },
      { k: "whatsapp_confirmar", t: "bool", etiqueta: "Ofrecer «Confirmar por WhatsApp» tras el pedido" },
      { k: "barra_fija", t: "texto", etiqueta: "Botón fijo en celulares", ayuda: "Texto del botón que sigue al visitante y lleva al formulario. Vacío = sin botón." },
    ],
  },
  {
    titulo: "Medición de anuncios",
    campos: [
      { k: "pixel_meta", t: "texto", etiqueta: "Píxel de Meta (Facebook / Instagram)", ph: "123456789012345", ayuda: "Solo el número. Registra PageView y Lead." },
      { k: "pixel_tiktok", t: "texto", etiqueta: "Píxel de TikTok", ph: "C1ABCDE2FGHIJ3KLM" },
      { k: "ga4", t: "texto", etiqueta: "Google Analytics 4", ph: "G-XXXXXXXXXX" },
    ],
  },
  {
    titulo: "Protección y dominio",
    campos: [
      { k: "turnstile_sitekey", t: "texto", etiqueta: "Turnstile · Site key", ayuda: "La clave pública del widget de Cloudflare Turnstile (gratis). Frena robots sin pedir que resuelvan nada." },
      { k: "dominio", t: "enlace", etiqueta: "Dirección final del sitio", ayuda: "Ej. https://mitienda.com. Se usa como dirección canónica y para la imagen al compartir." },
    ],
  },
];

export default function SitioEditor() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();

  const [sitio, setSitio] = useState<Sitio | null>(null);
  const [error, setError] = useState("");
  const [contenido, setContenido] = useState<ContenidoSitio | null>(null);
  const [nombre, setNombre] = useState("");
  const [estado, setEstado] = useState<"guardado" | "guardando" | "error">("guardado");
  const [panel, setPanel] = useState<Panel>({ v: "lista" });
  const [html, setHtml] = useState("");
  const [movil, setMovil] = useState(true);
  const [mostrar, setMostrar] = useState<"panel" | "vista">("panel");
  const [agregar, setAgregar] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const tab = (["diseno", "ajustes", "publicar", "envios"].includes(params.get("tab") || "") ? params.get("tab") : "diseno") as Tab;
  const irA = (t: Tab) => setParams(t === "diseno" ? {} : { tab: t }, { replace: true });

  const [cfAuto, setCfAuto] = useState(false);
  const pendientePub = useRef(false); // hay un guardado real que todavía no se publicó
  const sucio = useRef(false);
  const ultimo = useRef<{ contenido: ContenidoSitio; nombre: string } | null>(null);
  const iframe = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    api.sitio(id).then((s) => { setSitio(s); setContenido(s.contenido); setNombre(s.nombre); }).catch((e) => setError((e as Error).message));
    api.cfEstado(id).then((e) => setCfAuto(e.auto && e.configurado)).catch(() => {});
  }, [id]);

  // ---- cambios del usuario: marcan el documento como modificado
  const editar = useCallback((f: (c: ContenidoSitio) => ContenidoSitio) => {
    sucio.current = true;
    setContenido((c) => (c ? f(c) : c));
  }, []);
  const cambiarNombre = (n: string) => { sucio.current = true; setNombre(n); };

  // ---- guardado automático
  useEffect(() => {
    if (!contenido) return;
    ultimo.current = { contenido, nombre };
    if (!sucio.current) return;
    setEstado("guardando");
    const t = setTimeout(async () => {
      try {
        const s = await api.guardarSitio(id, { contenido, nombre: nombre.trim() || "Sitio" });
        sucio.current = false;
        pendientePub.current = true;
        setSitio((p) => (p ? { ...p, nombre: s.nombre, slug: s.slug, actualizado: s.actualizado } : s));
        setEstado("guardado");
      } catch (e) {
        setEstado("error");
        toast((e as Error).message, "error");
      }
    }, 900);
    return () => clearTimeout(t);
  }, [contenido, nombre, id, toast]);

  // publicación automática en Cloudflare: unos segundos después de guardar, si está activada
  useEffect(() => {
    if (!cfAuto || estado !== "guardado" || !pendientePub.current) return;
    const t = setTimeout(() => {
      pendientePub.current = false;
      api.cfPublicar(id).then(() => toast("Landing actualizada en Cloudflare")).catch((e) => toast((e as Error).message, "error"));
    }, 5000);
    return () => clearTimeout(t);
  }, [cfAuto, estado, sitio?.actualizado, id]); // eslint-disable-line react-hooks/exhaustive-deps

  // al salir con cambios pendientes, se guardan
  useEffect(() => () => {
    if (sucio.current && ultimo.current) {
      api.guardarSitio(id, { contenido: ultimo.current.contenido, nombre: ultimo.current.nombre.trim() || "Sitio" }).catch(() => {});
    }
  }, [id]);
  useEffect(() => {
    const f = (e: BeforeUnloadEvent) => { if (sucio.current) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", f);
    return () => window.removeEventListener("beforeunload", f);
  }, []);

  // ---- vista previa en vivo
  const seq = useRef(0);
  useEffect(() => {
    if (!contenido) return;
    const n = ++seq.current;
    const t = setTimeout(() => {
      api.vistaSitio(contenido, nombre).then((r) => { if (n === seq.current) setHtml(r.html); }).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [contenido, nombre]);

  // clic en la vista previa: selecciona el bloque
  useEffect(() => {
    const f = (e: MessageEvent) => {
      if (e.source !== iframe.current?.contentWindow || !e.data || e.data.pincel !== "bloque") return;
      const bid = String(e.data.id || "");
      if (contenido?.bloques.some((b) => b.id === bid)) { irA("diseno"); setPanel({ v: "bloque", id: bid }); setMostrar("panel"); }
    };
    window.addEventListener("message", f);
    return () => window.removeEventListener("message", f);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  const bloques = contenido?.bloques ?? [];
  const seleccionado = panel.v === "bloque" ? bloques.find((b) => b.id === panel.id) : undefined;
  useEffect(() => { if (panel.v === "bloque" && contenido && !seleccionado) setPanel({ v: "lista" }); }, [panel, contenido, seleccionado]);

  const ponerBloques = (f: (b: Bloque[]) => Bloque[]) => editar((c) => ({ ...c, bloques: f(c.bloques) }));
  const mover = (i: number, d: number) => ponerBloques((b) => { const j = i + d; if (j < 0 || j >= b.length) return b; const n = [...b]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const duplicar = (i: number) => ponerBloques((b) => { const n = [...b]; n.splice(i + 1, 0, { ...b[i], id: uid(), datos: JSON.parse(JSON.stringify(b[i].datos)) }); return n; });
  const quitar = (i: number) => ponerBloques((b) => b.filter((_, k) => k !== i));
  const anadir = (tipo: string) => {
    const nb = nuevoBloque(tipo);
    ponerBloques((b) => {
      const pie = b[b.length - 1]?.tipo === "pie" && tipo !== "pie" ? b.length - 1 : b.length; // antes del pie de página
      return [...b.slice(0, pie), nb, ...b.slice(pie)];
    });
    setPanel({ v: "bloque", id: nb.id });
    setAgregar(false);
  };

  if (error) return <div className="ed-vacio"><div className="glass" style={{ padding: 32, textAlign: "center" }}><p className="muted">{error}</p><button className="btn" onClick={() => nav("/sitios")}>Volver a sitios</button></div></div>;
  if (!sitio || !contenido) return <div className="loading"><Loader2 className="spin" size={26} /></div>;

  const tema = contenido.tema;
  return (
    <div className="editor se">
      <Fondo />
      <header className="ed-top">
        <button className="icon-btn" onClick={() => nav("/sitios")} aria-label="Volver"><ArrowLeft size={18} /></button>
        <input className="ed-nombre" value={nombre} aria-label="Nombre del sitio" onChange={(e) => cambiarNombre(e.target.value)} />
        <span className="subtle small ed-guardado">
          {estado === "guardado" ? <><Check size={12} /> Guardado</> : estado === "guardando" ? "Guardando…" : <span style={{ color: "var(--danger)" }}>Sin guardar</span>}
        </span>
        <div className="tabs se-tabs">
          {([["diseno", "Diseño", Wand2], ["ajustes", "Ajustes", Settings2], ["publicar", "Publicar", Rocket], ["envios", "Envíos", Inbox]] as const).map(([t, n, I]) => (
            <button key={t} className={`tab ${tab === t ? "active" : ""}`} onClick={() => irA(t)}>
              <I size={14} /> <span>{n}</span>
              {t === "envios" && sitio.envios_nuevos > 0 && <span className="se-contador">{sitio.envios_nuevos}</span>}
            </button>
          ))}
        </div>
        <div className="grow" />
        {tab === "diseno" && (
          <>
            <div className="tabs se-solo-movil">
              <button className={`tab ${mostrar === "panel" ? "active" : ""}`} onClick={() => setMostrar("panel")} aria-label="Editar"><PanelLeft size={14} /></button>
              <button className={`tab ${mostrar === "vista" ? "active" : ""}`} onClick={() => setMostrar("vista")} aria-label="Vista previa"><Eye size={14} /></button>
            </div>
            <div className="tabs se-oculto-movil">
              <button className={`tab ${movil ? "active" : ""}`} onClick={() => setMovil(true)} aria-label="Vista de celular" title="Celular"><Smartphone size={14} /></button>
              <button className={`tab ${!movil ? "active" : ""}`} onClick={() => setMovil(false)} aria-label="Vista de computador" title="Computador"><Monitor size={14} /></button>
            </div>
          </>
        )}
        <button className="btn sm" onClick={() => setBorrar(true)} aria-label="Eliminar sitio" title="Eliminar sitio"><Trash2 size={14} /></button>
        <button className="btn sm" onClick={async () => { const d = await api.duplicarSitio(id); toast("Sitio duplicado"); nav(`/sitios/${d.id}`); }} title="Duplicar sitio"><Copy size={14} /></button>
      </header>

      {tab === "diseno" ? (
        <div className="se-cuerpo" data-ver={mostrar}>
          <aside className="glass se-panel">
            {panel.v === "lista" && (
              <div className="stack gap-12">
                <button className="se-fila se-tema" onClick={() => setPanel({ v: "tema" })}>
                  <span className="se-ico" style={{ background: `linear-gradient(135deg, ${tema.color}, ${tema.acento})` }}><Palette size={15} color="#fff" /></span>
                  <span className="stack grow" style={{ textAlign: "left" }}><b>Colores y estilo</b><span className="subtle small">{tema.modo === "oscuro" ? "Oscuro" : "Claro"} · {FUENTES_SITIO.find((f) => f[0] === tema.fuente)?.[1] ?? "Moderna"}</span></span>
                  <ChevronRight size={16} />
                </button>
                <div className="row between"><span className="nav-label" style={{ margin: 0 }}>Bloques de la página</span><span className="subtle small">{bloques.length}</span></div>
                <div className="stack gap-6">
                  {bloques.map((b, i) => {
                    const def = BLOQUES[b.tipo];
                    if (!def) return null;
                    return (
                      <div key={b.id} className="se-fila">
                        <button className="se-fila-main" onClick={() => setPanel({ v: "bloque", id: b.id })}>
                          <span className="se-ico"><def.icono size={15} /></span>
                          <span className="stack grow" style={{ textAlign: "left", minWidth: 0 }}>
                            <b className="ellipsis">{def.nombre}</b>
                            <span className="subtle small ellipsis">{resumenBloque(b) || def.descripcion}</span>
                          </span>
                        </button>
                        <button className="icon-btn xs" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp size={13} /></button>
                        <button className="icon-btn xs" disabled={i === bloques.length - 1} onClick={() => mover(i, 1)} aria-label="Bajar"><ArrowDown size={13} /></button>
                      </div>
                    );
                  })}
                </div>
                <button className="btn" onClick={() => setAgregar(true)}><Plus size={15} /> Agregar bloque</button>
              </div>
            )}

            {panel.v === "bloque" && seleccionado && BLOQUES[seleccionado.tipo] && (
              <div className="stack gap-16">
                <div className="row gap-6">
                  <button className="btn ghost sm" onClick={() => setPanel({ v: "lista" })}><ArrowLeft size={14} /> Bloques</button>
                  <div className="grow" />
                  <button className="icon-btn xs" onClick={() => { const i = bloques.findIndex((b) => b.id === seleccionado.id); duplicar(i); }} aria-label="Duplicar bloque" title="Duplicar"><Copy size={13} /></button>
                  <button className="icon-btn xs" onClick={() => { quitar(bloques.findIndex((b) => b.id === seleccionado.id)); setPanel({ v: "lista" }); }} aria-label="Eliminar bloque" title="Eliminar"><Trash2 size={13} /></button>
                </div>
                <div className="stack gap-4"><h2 style={{ margin: 0, fontSize: 19 }}>{BLOQUES[seleccionado.tipo].nombre}</h2><span className="muted small">{BLOQUES[seleccionado.tipo].descripcion}</span></div>
                <FormCampos
                  key={seleccionado.id}
                  campos={BLOQUES[seleccionado.tipo].campos}
                  datos={seleccionado.datos}
                  sitioId={id}
                  onCambio={(d) => ponerBloques((b) => b.map((x) => (x.id === seleccionado.id ? { ...x, datos: d } : x)))}
                />
              </div>
            )}

            {panel.v === "tema" && (
              <div className="stack gap-16">
                <div className="row"><button className="btn ghost sm" onClick={() => setPanel({ v: "lista" })}><ArrowLeft size={14} /> Bloques</button></div>
                <div className="stack gap-4"><h2 style={{ margin: 0, fontSize: 19 }}>Colores y estilo</h2><span className="muted small">Se aplica a toda la página.</span></div>
                <div className="se-colores">
                  <label className="field"><span style={{ fontWeight: 500, fontSize: 13 }}>Color principal</span><input type="color" className="se-color" value={tema.color} onChange={(e) => editar((c) => ({ ...c, tema: { ...c.tema, color: e.target.value } }))} /></label>
                  <label className="field"><span style={{ fontWeight: 500, fontSize: 13 }}>Color de acento</span><input type="color" className="se-color" value={tema.acento} onChange={(e) => editar((c) => ({ ...c, tema: { ...c.tema, acento: e.target.value } }))} /></label>
                </div>
                <div className="field">
                  <label>Modo</label>
                  <div className="tabs">
                    {(["claro", "oscuro"] as const).map((m) => <button key={m} className={`tab ${tema.modo === m ? "active" : ""}`} onClick={() => editar((c) => ({ ...c, tema: { ...c.tema, modo: m } }))}>{m === "claro" ? "Claro" : "Oscuro"}</button>)}
                  </div>
                </div>
                <div className="field">
                  <label htmlFor="se-fuente">Tipografía</label>
                  <select id="se-fuente" className="select" value={tema.fuente} onChange={(e) => editar((c) => ({ ...c, tema: { ...c.tema, fuente: e.target.value } }))}>
                    {FUENTES_SITIO.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                  <span className="hint">Usan las fuentes del dispositivo: no hay que descargar nada y la página carga más rápido.</span>
                </div>
                <div className="field">
                  <label htmlFor="se-radio">Esquinas: {tema.radio}px</label>
                  <input id="se-radio" type="range" min={0} max={32} value={tema.radio} onChange={(e) => editar((c) => ({ ...c, tema: { ...c.tema, radio: Number(e.target.value) } }))} />
                </div>
              </div>
            )}
          </aside>

          <div className={`se-vista ${movil ? "movil" : ""}`}>
            <div className="se-marco">
              <iframe ref={iframe} title="Vista previa del sitio" srcDoc={html} sandbox="allow-scripts allow-popups" />
            </div>
          </div>
        </div>
      ) : (
        <div className="se-scroll">
          {tab === "ajustes" && (
            <div className="se-pagina">
              <section className="glass se-tarjeta">
                <h2>Dirección del sitio</h2>
                <div className="field">
                  <label htmlFor="se-slug">Nombre en la dirección</label>
                  <div className="row gap-6"><span className="muted small">/s/</span><input id="se-slug" className="input" defaultValue={sitio.slug} onBlur={async (e) => {
                    const v = e.target.value.trim();
                    if (!v || v === sitio.slug) return;
                    try { const s = await api.guardarSitio(id, { slug: v }); setSitio((p) => (p ? { ...p, slug: s.slug, url_publica: s.url_publica } : s)); e.target.value = s.slug; toast("Dirección actualizada"); } catch (er) { toast((er as Error).message, "error"); }
                  }} /></div>
                  <span className="hint">También es el nombre del proyecto en Cloudflare.</span>
                </div>
              </section>
              {AJUSTES.map((g) => (
                <section key={g.titulo} className="glass se-tarjeta">
                  <h2>{g.titulo}</h2>
                  <FormCampos campos={g.campos} datos={contenido.ajustes} sitioId={id} onCambio={(d) => editar((c) => ({ ...c, ajustes: d }))} />
                </section>
              ))}
            </div>
          )}
          {tab === "publicar" && <Publicar sitio={sitio} onAuto={setCfAuto} onCambio={(s) => setSitio((p) => (p ? { ...p, publicado: s.publicado, url_publica: s.url_publica } : s))} />}
          {tab === "envios" && <Envios sitioId={id} onLeidos={() => setSitio((p) => (p ? { ...p, envios_nuevos: 0 } : p))} />}
        </div>
      )}

      {agregar && (
        <Modal titulo={<>Agregar <em>bloque</em></>} descripcion="Se añade antes del pie de página." onCerrar={() => setAgregar(false)} ancho={680}>
          <div className="se-catalogo">
            {ORDEN_BLOQUES.map((t) => {
              const d = BLOQUES[t];
              return (
                <button key={t} className="se-cat" onClick={() => anadir(t)}>
                  <span className="se-ico"><d.icono size={17} /></span>
                  <b>{d.nombre}</b>
                  <span className="muted small">{d.descripcion}</span>
                </button>
              );
            })}
          </div>
        </Modal>
      )}
      {borrar && (
        <Confirmar titulo="Eliminar sitio" texto={`Se borra «${sitio.nombre}» con sus contactos recibidos en este panel. Si ya lo publicaste en Cloudflare, esa copia sigue ahí.`} accion="Eliminar"
          onCerrar={() => setBorrar(false)}
          onSi={async () => { sucio.current = false; await api.eliminarSitio(id); toast("Sitio eliminado"); nav("/sitios"); }} />
      )}
    </div>
  );
}

