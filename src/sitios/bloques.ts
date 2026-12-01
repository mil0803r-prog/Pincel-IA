/**
 * Catálogo de bloques del constructor de sitios.
 * Cada bloque declara sus campos; el editor genera el formulario a partir de aquí. Para añadir un bloque nuevo:
 * 1) defínelo aquí, 2) añade su función de render en pincel_ia/sitio_render.py (diccionario BLOQUES).
 */
import {
  Clock, Columns2, Gift, ListOrdered, Package, Star, Table2, HelpCircle, Image as ImageIcon, LayoutPanelTop, Megaphone, MessageSquareQuote, PlaySquare, ShieldCheck, ShoppingBag,
  Sparkles, Tag, TextCursorInput, Type, type LucideIcon,
} from "lucide-react";
import type { Bloque } from "../api";

export type Campo =
  | { k: string; t: "texto" | "largo" | "enlace" | "numero"; etiqueta: string; ayuda?: string; ph?: string }
  | { k: string; t: "imagen"; etiqueta: string; ayuda?: string }
  | { k: string; t: "select"; etiqueta: string; opciones: [string, string][] }
  | { k: string; t: "bool"; etiqueta: string; ayuda?: string }
  | { k: string; t: "marcas"; etiqueta: string; opciones: [string, string][] }
  | { k: string; t: "lista"; etiqueta: string; item: Campo[]; nuevo: () => Record<string, any>; titulo: (x: Record<string, any>) => string; max?: number; agregar: string };

export type DefBloque = {
  nombre: string;
  descripcion: string;
  icono: LucideIcon;
  campos: Campo[];
  nuevo: () => Record<string, any>;
};

const t = (k: string, etiqueta: string, ph?: string, ayuda?: string): Campo => ({ k, t: "texto", etiqueta, ph, ayuda });
const largo = (k: string, etiqueta: string, ph?: string, ayuda?: string): Campo => ({ k, t: "largo", etiqueta, ph, ayuda });
const enlace = (k = "enlace", etiqueta = "Enlace del botón", ayuda = "#pedido lleva al formulario. También sirve https://… o tel:+57…"): Campo => ({ k, t: "enlace", etiqueta, ayuda });
const img = (k = "imagen", etiqueta = "Imagen", ayuda?: string): Campo => ({ k, t: "imagen", etiqueta, ayuda });

export const BLOQUES: Record<string, DefBloque> = {
  aviso: {
    nombre: "Barra de aviso", descripcion: "Franja superior con un mensaje corto.", icono: Megaphone,
    campos: [t("texto", "Mensaje", "🚚 Envío gratis"), enlace("enlace", "Enlace (opcional)", "")],
    nuevo: () => ({ texto: "🚚 Envío gratis · Paga al recibir", enlace: "" }),
  },
  hero: {
    nombre: "Portada", descripcion: "El titular principal con imagen y botón.", icono: LayoutPanelTop,
    campos: [
      t("insignia", "Etiqueta superior", "Oferta por tiempo limitado"), t("titular", "Titular"), largo("subtitulo", "Subtítulo"),
      { k: "puntos", t: "lista", etiqueta: "Puntos clave", item: [t("texto", "Texto")], nuevo: () => ({ texto: "" }), titulo: (x) => x.texto || "Punto", agregar: "Agregar punto", max: 6 },
      t("boton", "Texto del botón"), enlace(), t("nota", "Nota bajo el botón"), img("imagen", "Imagen principal", "Mejor si es vertical o cuadrada."),
      { k: "alineacion", t: "select", etiqueta: "Alineación", opciones: [["izquierda", "Texto a la izquierda"], ["centro", "Centrado"]] },
    ],
    nuevo: () => ({ insignia: "", titular: "Tu titular aquí", subtitulo: "", puntos: [], boton: "Quiero el mío", enlace: "#pedido", nota: "", imagen: "", alineacion: "izquierda" }),
  },
  beneficios: {
    nombre: "Beneficios", descripcion: "Tarjetas con iconos y razones para comprar.", icono: Sparkles,
    campos: [
      t("titulo", "Título"),
      { k: "items", t: "lista", etiqueta: "Beneficios", item: [t("icono", "Icono (emoji)", "⚡"), t("titulo", "Título"), largo("texto", "Texto")], nuevo: () => ({ icono: "✅", titulo: "Beneficio", texto: "" }), titulo: (x) => x.titulo || "Beneficio", agregar: "Agregar beneficio", max: 12 },
    ],
    nuevo: () => ({ titulo: "¿Por qué elegirlo?", items: [{ icono: "⚡", titulo: "Resultados rápidos", texto: "" }, { icono: "🛡️", titulo: "Calidad garantizada", texto: "" }, { icono: "💳", titulo: "Paga al recibir", texto: "" }] }),
  },
  producto: {
    nombre: "Página de producto", descripcion: "Galería con miniaturas, precio, paquetes, stock y botón de compra.", icono: Package,
    campos: [
      t("titulo", "Nombre del producto"), t("calificacion", "Calificación (1 a 5)", "4.8"), t("resenas", "Cantidad de reseñas", "1.248"),
      largo("descripcion", "Descripción corta"),
      { k: "imagenes", t: "lista", etiqueta: "Fotos (la primera es la principal)", item: [img("imagen", "Foto")], nuevo: () => ({ imagen: "" }), titulo: (x) => (x.imagen ? "Foto" : "Foto vacía"), agregar: "Agregar foto", max: 10 },
      t("precio", "Precio", "$ 89.900"), t("precio_antes", "Precio anterior (tachado)", "$ 159.900"), t("ahorro", "Etiqueta de ahorro", "Ahorras 44%"),
      { k: "puntos", t: "lista", etiqueta: "Beneficios", item: [t("texto", "Texto")], nuevo: () => ({ texto: "" }), titulo: (x) => x.texto || "Beneficio", agregar: "Agregar beneficio", max: 8 },
      { k: "paquetes", t: "lista", etiqueta: "Paquetes (compra más y ahorra)", item: [t("etiqueta", "Nombre", "2 unidades"), t("precio", "Precio", "$ 149.900"), t("destacado", "Etiqueta", "Más vendido")], nuevo: () => ({ etiqueta: "1 unidad", precio: "", destacado: "" }), titulo: (x) => x.etiqueta || "Paquete", agregar: "Agregar paquete", max: 5 },
      t("stock_texto", "Aviso de stock", "Quedan pocas unidades"), { k: "stock_pct", t: "numero", etiqueta: "Barra de stock (5 a 95)", ayuda: "Cuánto de la barra aparece llena." },
      t("boton", "Texto del botón"), enlace(),
      { k: "sellos", t: "lista", etiqueta: "Sellos de confianza", item: [t("icono", "Icono (emoji)", "🚚"), t("texto", "Texto")], nuevo: () => ({ icono: "✅", texto: "" }), titulo: (x) => x.texto || "Sello", agregar: "Agregar sello", max: 6 },
    ],
    nuevo: () => ({ titulo: "Nombre de tu producto", calificacion: "4.8", resenas: "", descripcion: "", imagenes: [{ imagen: "" }], precio: "$ 89.900", precio_antes: "", ahorro: "", puntos: [], paquetes: [], stock_texto: "", stock_pct: 30, boton: "Comprar ahora", enlace: "#pedido", sellos: [] }),
  },
  pasos: {
    nombre: "Cómo funciona", descripcion: "Pasos numerados: qué hace el cliente, en orden.", icono: ListOrdered,
    campos: [t("titulo", "Título"), { k: "items", t: "lista", etiqueta: "Pasos", item: [t("titulo", "Título"), largo("texto", "Texto")], nuevo: () => ({ titulo: "Paso", texto: "" }), titulo: (x) => x.titulo || "Paso", agregar: "Agregar paso", max: 8 }],
    nuevo: () => ({ titulo: "Cómo funciona", items: [{ titulo: "Pides hoy", texto: "" }, { titulo: "Lo recibes", texto: "" }, { titulo: "Pagas al recibir", texto: "" }] }),
  },
  comparativa: {
    nombre: "Comparativa", descripcion: "Tabla «nosotros contra otros» con ✓ y ✕.", icono: Table2,
    campos: [
      t("titulo", "Título"), t("etiqueta_nosotros", "Columna tuya", "Nosotros"), t("etiqueta_otros", "Columna de la competencia", "Otros"),
      { k: "items", t: "lista", etiqueta: "Filas", item: [t("caracteristica", "Característica"), { k: "nosotros", t: "bool", etiqueta: "Lo tienes tú" }, { k: "otros", t: "bool", etiqueta: "Lo tienen otros" }], nuevo: () => ({ caracteristica: "Característica", nosotros: true, otros: false }), titulo: (x) => x.caracteristica || "Fila", agregar: "Agregar fila", max: 12 },
    ],
    nuevo: () => ({ titulo: "Por qué elegirnos", etiqueta_nosotros: "Nosotros", etiqueta_otros: "Otros", items: [{ caracteristica: "Pago contra entrega", nosotros: true, otros: false }] }),
  },
  calificaciones: {
    nombre: "Calificaciones", descripcion: "Promedio de estrellas con barras por puntaje.", icono: Star,
    campos: [
      t("titulo", "Título"), t("promedio", "Promedio", "4.8"), t("total", "Total de reseñas", "1.248"),
      { k: "barras", t: "lista", etiqueta: "Barras", item: [{ k: "estrellas", t: "numero", etiqueta: "Estrellas (1 a 5)" }, { k: "pct", t: "numero", etiqueta: "Porcentaje (0 a 100)" }], nuevo: () => ({ estrellas: 5, pct: 80 }), titulo: (x) => `${x.estrellas} estrellas · ${x.pct}%`, agregar: "Agregar barra", max: 5 },
    ],
    nuevo: () => ({ titulo: "Opiniones de clientes", promedio: "4.8", total: "", barras: [{ estrellas: 5, pct: 86 }, { estrellas: 4, pct: 9 }, { estrellas: 3, pct: 3 }, { estrellas: 2, pct: 1 }, { estrellas: 1, pct: 1 }] }),
  },
  antes_despues: {
    nombre: "Antes y después", descripcion: "Dos fotos lado a lado para mostrar el resultado.", icono: Columns2,
    campos: [t("titulo", "Título"), largo("texto", "Texto"), img("imagen_antes", "Foto de antes"), img("imagen_despues", "Foto de después")],
    nuevo: () => ({ titulo: "Resultados que se ven", texto: "", imagen_antes: "", imagen_despues: "" }),
  },
  oferta: {
    nombre: "Producto y precio", descripcion: "Imagen, descripción y precio destacado.", icono: Tag,
    campos: [
      t("titulo", "Título"), largo("descripcion", "Descripción", undefined, "Una línea en blanco separa párrafos; empieza con '- ' para hacer una lista."),
      { k: "puntos", t: "lista", etiqueta: "Qué incluye", item: [t("texto", "Texto")], nuevo: () => ({ texto: "" }), titulo: (x) => x.texto || "Punto", agregar: "Agregar punto", max: 10 },
      t("precio", "Precio", "$ 89.900"), t("precio_antes", "Precio anterior (tachado)", "$ 159.900"), t("ahorro", "Etiqueta de ahorro", "Ahorras 44%"),
      t("escasez", "Aviso de escasez", "Últimas 12 unidades"), t("boton", "Texto del botón"), enlace(), img("imagen", "Imagen del producto"),
    ],
    nuevo: () => ({ titulo: "Todo lo que incluye tu pedido", descripcion: "", puntos: [], precio: "$ 89.900", precio_antes: "$ 159.900", ahorro: "", escasez: "", boton: "Pedir ahora", enlace: "#pedido", imagen: "" }),
  },
  productos: {
    nombre: "Catálogo de productos", descripcion: "Cuadrícula de productos con botón de pedido.", icono: ShoppingBag,
    campos: [
      t("titulo", "Título"),
      { k: "items", t: "lista", etiqueta: "Productos", item: [t("nombre", "Nombre"), img("imagen", "Imagen"), t("precio", "Precio"), t("precio_antes", "Precio anterior"), t("etiqueta", "Etiqueta", "Oferta"), t("boton", "Texto del botón"), enlace("enlace", "Enlace (vacío = WhatsApp)", "Si lo dejas vacío, el botón abre WhatsApp con el nombre del producto.")], nuevo: () => ({ nombre: "Producto", imagen: "", precio: "$ 49.900", precio_antes: "", etiqueta: "", enlace: "", boton: "Pedir por WhatsApp" }), titulo: (x) => x.nombre || "Producto", agregar: "Agregar producto", max: 40 },
    ],
    nuevo: () => ({ titulo: "Los más vendidos", items: [{ nombre: "Producto 1", imagen: "", precio: "$ 49.900", precio_antes: "", etiqueta: "", enlace: "", boton: "Pedir por WhatsApp" }] }),
  },
  galeria: {
    nombre: "Galería", descripcion: "Carrusel de fotos que se desliza.", icono: ImageIcon,
    campos: [t("titulo", "Título"), { k: "imagenes", t: "lista", etiqueta: "Fotos", item: [img("imagen", "Foto"), t("texto", "Descripción (accesibilidad)")], nuevo: () => ({ imagen: "", texto: "" }), titulo: (x) => x.texto || (x.imagen ? "Foto" : "Foto vacía"), agregar: "Agregar foto", max: 20 }],
    nuevo: () => ({ titulo: "Mira los resultados", imagenes: [{ imagen: "", texto: "" }] }),
  },
  video: {
    nombre: "Video", descripcion: "YouTube o un archivo MP4; carga solo al tocarlo.", icono: PlaySquare,
    campos: [t("titulo", "Título"), { k: "url", t: "enlace", etiqueta: "Dirección del video", ayuda: "Enlace de YouTube o un archivo .mp4 por https." }],
    nuevo: () => ({ titulo: "Míralo en acción", url: "" }),
  },
  testimonios: {
    nombre: "Testimonios", descripcion: "Reseñas de clientes con estrellas.", icono: MessageSquareQuote,
    campos: [
      t("titulo", "Título"),
      { k: "items", t: "lista", etiqueta: "Testimonios", item: [t("nombre", "Nombre"), t("lugar", "Ciudad"), largo("texto", "Opinión"), { k: "estrellas", t: "numero", etiqueta: "Estrellas (1 a 5)" }, img("foto", "Foto (opcional)")], nuevo: () => ({ nombre: "Cliente", lugar: "", texto: "", estrellas: 5, foto: "" }), titulo: (x) => x.nombre || "Testimonio", agregar: "Agregar testimonio", max: 12 },
    ],
    nuevo: () => ({ titulo: "Lo que dicen nuestros clientes", items: [{ nombre: "María G.", lugar: "Medellín", texto: "Excelente producto, llegó rápido.", estrellas: 5, foto: "" }] }),
  },
  cuenta: {
    nombre: "Cuenta regresiva", descripcion: "Contador de urgencia que reinicia por visitante.", icono: Clock,
    campos: [t("texto", "Texto"), { k: "minutos", t: "numero", etiqueta: "Minutos", ayuda: "Cada visitante ve su propio contador." }, t("boton", "Texto del botón"), enlace()],
    nuevo: () => ({ texto: "La oferta termina en", minutos: 15, boton: "Aprovechar la oferta", enlace: "#pedido" }),
  },
  garantia: {
    nombre: "Garantía y sellos", descripcion: "Refuerza la confianza antes de comprar.", icono: ShieldCheck,
    campos: [t("titulo", "Título"), largo("texto", "Texto"), { k: "items", t: "lista", etiqueta: "Sellos", item: [t("icono", "Icono (emoji)", "🚚"), t("texto", "Texto")], nuevo: () => ({ icono: "✅", texto: "" }), titulo: (x) => x.texto || "Sello", agregar: "Agregar sello", max: 8 }],
    nuevo: () => ({ titulo: "Compra sin riesgos", texto: "", items: [{ icono: "🚚", texto: "Envío gratis" }, { icono: "💵", texto: "Pago contra entrega" }] }),
  },
  formulario: {
    nombre: "Formulario de pedido", descripcion: "Recoge nombre, celular y dirección. Llega a tu panel.", icono: TextCursorInput,
    campos: [
      t("titulo", "Título"), largo("subtitulo", "Subtítulo"),
      { k: "campos", t: "marcas", etiqueta: "Datos que pides", opciones: [["nombre", "Nombre"], ["telefono", "Celular"], ["correo", "Correo"], ["ciudad", "Ciudad"], ["direccion", "Dirección"], ["notas", "Comentarios"]] },
      { k: "entrega", t: "bool", etiqueta: "Ciudad y dirección obligatorias", ayuda: "Desactívalo si solo captas contactos." },
      { k: "ofertas", t: "lista", etiqueta: "Ofertas a elegir", item: [t("etiqueta", "Nombre", "2 unidades"), t("precio", "Precio", "$ 149.900")], nuevo: () => ({ etiqueta: "1 unidad", precio: "" }), titulo: (x) => x.etiqueta || "Oferta", agregar: "Agregar oferta", max: 6 },
      t("boton", "Texto del botón"), t("pago", "Nota bajo el botón", "Pago contra entrega"), largo("exito", "Mensaje al enviar"),
    ],
    nuevo: () => ({ titulo: "Haz tu pedido ahora", subtitulo: "", campos: { nombre: true, telefono: true, ciudad: true, direccion: true, correo: false, notas: false }, entrega: true, ofertas: [], boton: "Confirmar mi pedido", pago: "Pago contra entrega: pagas cuando recibes.", exito: "Un asesor te contactará en los próximos minutos para confirmar tu pedido." }),
  },
  faq: {
    nombre: "Preguntas frecuentes", descripcion: "Acordeón que resuelve dudas.", icono: HelpCircle,
    campos: [t("titulo", "Título"), { k: "items", t: "lista", etiqueta: "Preguntas", item: [t("pregunta", "Pregunta"), largo("respuesta", "Respuesta")], nuevo: () => ({ pregunta: "¿Pregunta?", respuesta: "" }), titulo: (x) => x.pregunta || "Pregunta", agregar: "Agregar pregunta", max: 20 }],
    nuevo: () => ({ titulo: "Preguntas frecuentes", items: [{ pregunta: "¿Cómo pago?", respuesta: "Pagas en efectivo cuando recibes tu pedido." }] }),
  },
  texto: {
    nombre: "Texto libre", descripcion: "Título y párrafos o listas.", icono: Type,
    campos: [t("titulo", "Título"), largo("texto", "Texto", undefined, "Una línea en blanco separa párrafos; empieza con '- ' para hacer una lista.")],
    nuevo: () => ({ titulo: "", texto: "" }),
  },
  pie: {
    nombre: "Pie de página", descripcion: "Derechos y enlaces legales.", icono: Gift,
    campos: [t("texto", "Texto"), { k: "enlaces", t: "lista", etiqueta: "Enlaces", item: [t("texto", "Texto"), enlace("url", "Dirección", "")], nuevo: () => ({ texto: "Política de privacidad", url: "" }), titulo: (x) => x.texto || "Enlace", agregar: "Agregar enlace", max: 6 }],
    nuevo: () => ({ texto: "© Tu marca. Todos los derechos reservados.", enlaces: [] }),
  },
};

export const ORDEN_BLOQUES = ["hero", "producto", "beneficios", "oferta", "productos", "antes_despues", "pasos", "calificaciones", "comparativa", "galeria", "video", "testimonios", "cuenta", "garantia", "formulario", "faq", "texto", "aviso", "pie"];

export const uid = () => "b" + Math.random().toString(16).slice(2, 10);
export const nuevoBloque = (tipo: string): Bloque => ({ id: uid(), tipo, datos: BLOQUES[tipo].nuevo() });

/** Una línea que identifica el bloque en la lista. */
export function resumenBloque(b: Bloque): string {
  const d = b.datos;
  const v = d.titular || d.titulo || d.texto || d.nombre || (d.items?.[0]?.nombre ?? d.items?.[0]?.titulo ?? "");
  return String(v || "").slice(0, 60);
}

export const FUENTES_SITIO: [string, string][] = [["moderna", "Moderna (sistema)"], ["elegante", "Elegante (serif)"], ["redonda", "Redondeada"], ["tecnica", "Técnica (mono)"]];
