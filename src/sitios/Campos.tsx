import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ImageIcon, Loader2, Plus, Trash2, Upload, X } from "lucide-react";
import { api, type Imagen, type MedioSitio } from "../api";
import { Modal, useToast } from "../components/ui";
import type { Campo } from "./bloques";

/* ---------------- selector de imagen ---------------- */

type Pestana = "subidas" | "biblioteca" | "enlace";

export function SelectorImagen({ sitioId, onElegir, onCerrar }: { sitioId: string; onElegir: (url: string) => void; onCerrar: () => void }) {
  const [pestana, setPestana] = useState<Pestana>("subidas");
  const [medios, setMedios] = useState<MedioSitio[] | null>(null);
  const [biblioteca, setBiblioteca] = useState<Imagen[]>([]);
  const [siguiente, setSiguiente] = useState<number | null>(0);
  const [cargando, setCargando] = useState(false);
  const [subiendo, setSubiendo] = useState(0);
  const [enlace, setEnlace] = useState("");
  const archivo = useRef<HTMLInputElement>(null);
  const toast = useToast();

  useEffect(() => { api.mediosSitio(sitioId).then(setMedios).catch(() => setMedios([])); }, [sitioId]);

  const masBiblioteca = useCallback(async () => {
    if (siguiente === null || cargando) return;
    setCargando(true);
    try {
      const r = await api.imagenes(undefined, siguiente, 48);
      setBiblioteca((p) => [...p, ...r.imagenes]);
      setSiguiente(r.siguiente);
    } catch {
      setSiguiente(null);
    } finally {
      setCargando(false);
    }
  }, [siguiente, cargando]);
  useEffect(() => { if (pestana === "biblioteca" && biblioteca.length === 0 && siguiente === 0) masBiblioteca(); }, [pestana]); // eslint-disable-line react-hooks/exhaustive-deps

  async function subir(files: FileList | File[]) {
    const lista = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (!lista.length) return;
    setSubiendo(lista.length);
    let ultima: MedioSitio | null = null;
    for (const f of lista) {
      try {
        ultima = await api.subirMedioSitio(sitioId, f);
        setMedios((p) => [ultima!, ...(p ?? [])]);
      } catch (e) {
        toast((e as Error).message, "error");
      }
      setSubiendo((n) => n - 1);
    }
    if (lista.length === 1 && ultima) onElegir(ultima.url); // una sola foto: se usa de una vez
  }

  async function quitar(m: MedioSitio) {
    try {
      await api.quitarMedioSitio(sitioId, m.id);
      setMedios((p) => (p ?? []).filter((x) => x.id !== m.id));
    } catch (e) {
      toast((e as Error).message, "error");
    }
  }

  return (
    <Modal titulo={<>Elegir <em>imagen</em></>} onCerrar={onCerrar} ancho={720}>
      <div className="tabs" style={{ marginBottom: 14 }}>
        {([["subidas", "Subidas del sitio"], ["biblioteca", "Mi biblioteca"], ["enlace", "Desde un enlace"]] as const).map(([id, n]) => (
          <button key={id} className={`tab ${pestana === id ? "active" : ""}`} onClick={() => setPestana(id)}>{n}</button>
        ))}
      </div>
      {pestana === "subidas" && (
        <>
          <input ref={archivo} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) subir(e.target.files); e.target.value = ""; }} />
          <button className="se-soltar" onClick={() => archivo.current?.click()}
            onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
            onDrop={(e) => { e.preventDefault(); subir(e.dataTransfer.files); }}>
            {subiendo ? <Loader2 size={18} className="spin" /> : <Upload size={18} />}
            <b>{subiendo ? `Subiendo ${subiendo}…` : "Subir imágenes"}</b>
            <span className="subtle small">Arrastra aquí o haz clic · PNG, JPG, WEBP</span>
          </button>
          <div className="se-fototira">
            {(medios ?? []).map((m) => (
              <div key={m.id} className="se-foto">
                <button onClick={() => onElegir(m.url)} aria-label="Usar esta imagen"><img src={m.miniatura} alt="" loading="lazy" /></button>
                <button className="se-foto-x" onClick={() => quitar(m)} aria-label="Quitar" title="Quitar del sitio"><X size={12} /></button>
              </div>
            ))}
            {medios && medios.length === 0 && !subiendo && <p className="muted small" style={{ gridColumn: "1 / -1" }}>Aún no subes imágenes a este sitio.</p>}
          </div>
        </>
      )}
      {pestana === "biblioteca" && (
        <div className="se-fototira">
          {biblioteca.map((i) => (
            <div key={i.id} className="se-foto"><button onClick={() => onElegir(i.ruta)} aria-label="Usar esta imagen"><img src={i.miniatura} alt="" loading="lazy" /></button></div>
          ))}
          {!cargando && biblioteca.length === 0 && <p className="muted small" style={{ gridColumn: "1 / -1" }}>Tu biblioteca está vacía. Crea una campaña y verás aquí sus imágenes.</p>}
          {siguiente !== null && <button className="btn sm" style={{ gridColumn: "1 / -1" }} onClick={masBiblioteca} disabled={cargando}>{cargando ? <Loader2 size={14} className="spin" /> : null} Cargar más</button>}
        </div>
      )}
      {pestana === "enlace" && (
        <div className="field">
          <label htmlFor="se-enlace">Dirección de la imagen</label>
          <input id="se-enlace" className="input" placeholder="https://…" value={enlace} onChange={(e) => setEnlace(e.target.value)} />
          <span className="hint">Debe empezar con https://. Para mayor velocidad es mejor subir la imagen: así se optimiza a WebP.</span>
          <button className="btn primary" style={{ alignSelf: "flex-start", marginTop: 8 }} disabled={!/^https:\/\/\S+$/.test(enlace.trim())} onClick={() => onElegir(enlace.trim())}>Usar esta imagen</button>
        </div>
      )}
    </Modal>
  );
}

/* ---------------- formulario genérico ---------------- */

type Datos = Record<string, any>;

export function FormCampos({ campos, datos, onCambio, sitioId }: { campos: Campo[]; datos: Datos; onCambio: (d: Datos) => void; sitioId: string }) {
  const poner = (k: string, v: unknown) => onCambio({ ...datos, [k]: v });
  return (
    <div className="stack gap-12">
      {campos.map((c) => (
        <CampoUI key={c.k} campo={c} valor={datos[c.k]} onValor={(v) => poner(c.k, v)} sitioId={sitioId} />
      ))}
    </div>
  );
}

function CampoUI({ campo, valor, onValor, sitioId }: { campo: Campo; valor: any; onValor: (v: unknown) => void; sitioId: string }) {
  const [elegir, setElegir] = useState(false);
  const id = useId();
  switch (campo.t) {
    case "texto":
    case "enlace":
    case "numero":
      return (
        <div className="field">
          <label htmlFor={id}>{campo.etiqueta}</label>
          <input id={id} className="input" type={campo.t === "numero" ? "number" : "text"} value={valor ?? ""} placeholder={"ph" in campo ? campo.ph : undefined}
            onChange={(e) => onValor(campo.t === "numero" ? (e.target.value === "" ? "" : Number(e.target.value)) : e.target.value)} />
          {campo.ayuda && <span className="hint">{campo.ayuda}</span>}
        </div>
      );
    case "largo":
      return (
        <div className="field">
          <label htmlFor={id}>{campo.etiqueta}</label>
          <textarea id={id} className="textarea" rows={3} value={valor ?? ""} placeholder={campo.ph} onChange={(e) => onValor(e.target.value)} />
          {campo.ayuda && <span className="hint">{campo.ayuda}</span>}
        </div>
      );
    case "select":
      return (
        <div className="field">
          <label htmlFor={id}>{campo.etiqueta}</label>
          <select id={id} className="select" value={valor ?? campo.opciones[0][0]} onChange={(e) => onValor(e.target.value)}>
            {campo.opciones.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </div>
      );
    case "bool":
      return (
        <label className="se-check">
          <input type="checkbox" checked={valor ?? true} onChange={(e) => onValor(e.target.checked)} />
          <span><b>{campo.etiqueta}</b>{campo.ayuda && <small>{campo.ayuda}</small>}</span>
        </label>
      );
    case "marcas":
      return (
        <div className="field">
          <label>{campo.etiqueta}</label>
          <div className="se-marcas">
            {campo.opciones.map(([k, n]) => (
              <label key={k} className={`chip ${valor?.[k] ? "on" : ""}`}>
                <input type="checkbox" hidden checked={Boolean(valor?.[k])} onChange={(e) => onValor({ ...(valor ?? {}), [k]: e.target.checked })} />
                {n}
              </label>
            ))}
          </div>
        </div>
      );
    case "imagen":
      return (
        <div className="field">
          <label>{campo.etiqueta}</label>
          <div className="se-img">
            {valor ? <img src={valor} alt="" /> : <span className="se-img-vacia"><ImageIcon size={20} /></span>}
            <div className="stack gap-6 grow">
              <button className="btn sm" onClick={() => setElegir(true)}><ImageIcon size={14} /> {valor ? "Cambiar" : "Elegir imagen"}</button>
              {valor && <button className="btn ghost sm" onClick={() => onValor("")}><Trash2 size={14} /> Quitar</button>}
            </div>
          </div>
          {campo.ayuda && <span className="hint">{campo.ayuda}</span>}
          {elegir && <SelectorImagen sitioId={sitioId} onElegir={(u) => { onValor(u); setElegir(false); }} onCerrar={() => setElegir(false)} />}
        </div>
      );
    case "lista":
      return <ListaUI campo={campo} items={Array.isArray(valor) ? valor : []} onItems={onValor} sitioId={sitioId} />;
  }
}

function ListaUI({ campo, items, onItems, sitioId }: { campo: Extract<Campo, { t: "lista" }>; items: Datos[]; onItems: (v: Datos[]) => void; sitioId: string }) {
  const [abierto, setAbierto] = useState<number | null>(null);
  const mover = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    onItems(n);
    setAbierto(abierto === i ? j : abierto === j ? i : abierto);
  };
  return (
    <div className="field">
      <label>{campo.etiqueta} <span className="subtle">({items.length})</span></label>
      <div className="se-lista">
        {items.map((it, i) => (
          <div key={i} className={`se-item ${abierto === i ? "abierto" : ""}`}>
            <div className="se-item-cab">
              <button className="se-item-titulo" onClick={() => setAbierto(abierto === i ? null : i)} aria-expanded={abierto === i}>
                {abierto === i ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span className="ellipsis">{campo.titulo(it)}</span>
              </button>
              <button className="icon-btn xs" disabled={i === 0} onClick={() => mover(i, -1)} aria-label="Subir"><ArrowUp size={13} /></button>
              <button className="icon-btn xs" disabled={i === items.length - 1} onClick={() => mover(i, 1)} aria-label="Bajar"><ArrowDown size={13} /></button>
              <button className="icon-btn xs" onClick={() => { onItems(items.filter((_, k) => k !== i)); setAbierto(null); }} aria-label="Quitar"><Trash2 size={13} /></button>
            </div>
            {abierto === i && (
              <div className="se-item-cuerpo">
                <FormCampos campos={campo.item} datos={it} sitioId={sitioId} onCambio={(d) => onItems(items.map((x, k) => (k === i ? d : x)))} />
              </div>
            )}
          </div>
        ))}
      </div>
      {(!campo.max || items.length < campo.max) && (
        <button className="btn sm" style={{ alignSelf: "flex-start" }} onClick={() => { onItems([...items, campo.nuevo()]); setAbierto(items.length); }}>
          <Plus size={14} /> {campo.agregar}
        </button>
      )}
    </div>
  );
}

