/** Plantillas listas para vender: pones tus fotos o videos y queda armado con cortes, transiciones, efectos y textos. */
import { compactarPrincipal, nuevoClip, TEXTO_BASE, type Animacion, type Clip, type Efecto, type EstiloTexto, type Formato, type Medio, type Proyecto, type Transicion } from "./tipos";

type TextoPlantilla = { desde: number; dur: number; estilo: Partial<EstiloTexto>; y: number; entra: Animacion; sale?: Animacion; pista?: "texto" | "texto2" };
export type Plantilla = {
  id: string;
  nombre: string;
  descripcion: string;
  formato: Formato;
  colores: [string, string];
  tomas: { dur: number; efecto: Efecto; transicion: Transicion }[];
  textos: TextoPlantilla[];
};

const CTA: Partial<EstiloTexto> = { contenido: "Pídelo por WhatsApp 👇", tamano: 4.6, color: "#ffffff", fondo: "#16a34a", contorno: "" };

export const PLANTILLAS: Plantilla[] = [
  {
    id: "lanzamiento", nombre: "Lanzamiento", descripcion: "3 tomas con zoom, título y llamado a WhatsApp", formato: "9:16", colores: ["#8b5cf6", "#ec4899"],
    tomas: [
      { dur: 2.5, efecto: "acercar", transicion: "ninguna" },
      { dur: 2.5, efecto: "alejar", transicion: "zoom" },
      { dur: 2.5, efecto: "acercar", transicion: "zoom" },
    ],
    textos: [
      { desde: 0.1, dur: 2.3, estilo: { contenido: "NUEVO", tamano: 11, fuente: "Arial Black", color: "#ffffff", contorno: "#000000" }, y: -0.32, entra: "pop", sale: "fundido" },
      { desde: 2.6, dur: 2.3, estilo: { contenido: "Calidad que se nota", tamano: 5, negrita: true, fondo: "rgba(0,0,0,0.55)", contorno: "" }, y: 0.3, entra: "subir", sale: "fundido" },
      { desde: 5.1, dur: 2.4, estilo: CTA, y: 0.32, entra: "rebote" },
    ],
  },
  {
    id: "oferta", nombre: "Oferta relámpago", descripcion: "4 cortes rápidos con destellos y precio grande", formato: "9:16", colores: ["#f59e0b", "#ef4444"],
    tomas: [
      { dur: 1.6, efecto: "pulso", transicion: "ninguna" },
      { dur: 1.6, efecto: "pulso", transicion: "blanco" },
      { dur: 1.6, efecto: "pulso", transicion: "blanco" },
      { dur: 1.6, efecto: "pulso", transicion: "blanco" },
    ],
    textos: [
      { desde: 0, dur: 3.2, estilo: { contenido: "⚡ OFERTA RELÁMPAGO", tamano: 5.5, fuente: "Arial Black", color: "#111111", fondo: "#facc15", contorno: "" }, y: -0.34, entra: "pop" },
      { desde: 1.6, dur: 4.8, estilo: { contenido: "-50%", tamano: 17, fuente: "Impact", color: "#ffffff", contorno: "#dc2626", negrita: true }, y: 0.02, entra: "zoom", pista: "texto2" },
      { desde: 3.2, dur: 3.2, estilo: { contenido: "Solo por hoy", tamano: 5, color: "#ffffff", fondo: "#dc2626", contorno: "" }, y: -0.34, entra: "maquina" },
    ],
  },
  {
    id: "antes-despues", nombre: "Antes y después", descripcion: "2 tomas con barrido; ideal para resultados", formato: "9:16", colores: ["#0ea5e9", "#22c55e"],
    tomas: [
      { dur: 3, efecto: "ninguno", transicion: "ninguna" },
      { dur: 3, efecto: "acercar", transicion: "barrido" },
    ],
    textos: [
      { desde: 0, dur: 3, estilo: { contenido: "ANTES", tamano: 7, fuente: "Arial Black", color: "#ffffff", fondo: "#475569", contorno: "" }, y: -0.38, entra: "izquierda" },
      { desde: 3, dur: 3, estilo: { contenido: "DESPUÉS ✨", tamano: 7, fuente: "Arial Black", color: "#ffffff", fondo: "#16a34a", contorno: "" }, y: -0.38, entra: "pop" },
    ],
  },
  {
    id: "catalogo", nombre: "Catálogo", descripcion: "5 productos con paneo y empuje lateral", formato: "9:16", colores: ["#14b8a6", "#6366f1"],
    tomas: [
      { dur: 2, efecto: "paneo-izq", transicion: "ninguna" },
      { dur: 2, efecto: "paneo-der", transicion: "deslizar" },
      { dur: 2, efecto: "paneo-izq", transicion: "deslizar" },
      { dur: 2, efecto: "paneo-der", transicion: "deslizar" },
      { dur: 2, efecto: "paneo-izq", transicion: "deslizar" },
    ],
    textos: [
      { desde: 0, dur: 2, estilo: { contenido: "Nuestro catálogo", tamano: 8, fuente: "Instrument Serif", negrita: false, contorno: "" }, y: 0, entra: "maquina", sale: "fundido" },
      { desde: 2, dur: 8, estilo: { contenido: "Envío gratis 🚚", tamano: 4.2, color: "#111111", fondo: "#ffffff", contorno: "" }, y: 0.38, entra: "izquierda" },
    ],
  },
  {
    id: "testimonio", nombre: "Testimonio", descripcion: "Reseña con estrellas y frase que se escribe sola", formato: "9:16", colores: ["#eab308", "#f97316"],
    tomas: [
      { dur: 3, efecto: "acercar", transicion: "ninguna" },
      { dur: 3, efecto: "acercar", transicion: "fundido" },
      { dur: 3, efecto: "acercar", transicion: "fundido" },
    ],
    textos: [
      { desde: 0.2, dur: 8.8, estilo: { contenido: "⭐⭐⭐⭐⭐", tamano: 6, contorno: "" }, y: -0.36, entra: "pop" },
      { desde: 1, dur: 7.6, estilo: { contenido: "“Me encantó,\nllegó rapidísimo”", tamano: 6, fuente: "Instrument Serif", negrita: false, fondo: "rgba(0,0,0,0.5)", contorno: "" }, y: 0.26, entra: "maquina", pista: "texto2" },
    ],
  },
  {
    id: "youtube", nombre: "Intro YouTube", descripcion: "Horizontal 16:9 con desenfoque y botón de suscribirse", formato: "16:9", colores: ["#ef4444", "#111827"],
    tomas: [
      { dur: 3, efecto: "acercar", transicion: "ninguna" },
      { dur: 3, efecto: "alejar", transicion: "desenfoque" },
      { dur: 3, efecto: "acercar", transicion: "desenfoque" },
    ],
    textos: [
      { desde: 0.2, dur: 3.6, estilo: { contenido: "Título del video", tamano: 10, fuente: "Arial Black", contorno: "#000000" }, y: 0, entra: "zoom", sale: "fundido" },
      { desde: 6.2, dur: 2.8, estilo: { contenido: "🔔 Suscríbete", tamano: 6, color: "#ffffff", fondo: "#dc2626", contorno: "" }, y: 0.3, entra: "rebote" },
    ],
  },
];

export const duracionPlantilla = (pl: Plantilla) => pl.tomas.reduce((s, t) => s + t.dur, 0);

/** Arma la línea de tiempo con la plantilla. Conserva la música; reemplaza videos, fotos y textos. */
export function aplicarPlantilla(p: Proyecto, pl: Plantilla, medios: Medio[]): Proyecto {
  const visuales = medios.filter((m) => m.tipo !== "audio");
  if (!visuales.length) return p;
  const tomas: Clip[] = pl.tomas.map((t, i) => {
    const m = visuales[i % visuales.length];
    const c = nuevoClip(m.tipo, "principal", i * 100, m, t.dur);
    if (m.tipo === "video") c.salida = Math.min(m.duracion, t.dur);
    c.encaje = "llenar";
    c.efecto = t.efecto;
    c.transicion = i === 0 ? "ninguna" : t.transicion;
    c.durTransicion = t.transicion === "blanco" ? 0.4 : 0.6;
    return c;
  });
  const textos: Clip[] = pl.textos.map((t) => {
    const c = nuevoClip("texto", t.pista ?? "texto", t.desde, undefined, t.dur);
    c.texto = { ...TEXTO_BASE, ...t.estilo };
    c.y = t.y;
    c.animEntrada = t.entra;
    c.animSalida = t.sale ?? "ninguna";
    return c;
  });
  const audios = p.clips.filter((c) => c.tipo === "audio");
  return { ...p, formato: pl.formato, clips: compactarPrincipal([...tomas, ...textos, ...audios]) };
}
