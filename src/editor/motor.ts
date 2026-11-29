/**
 * Motor del editor: dibuja el fotograma del instante `t` en un lienzo y mantiene sincronizados los
 * videos y audios. Se usa igual para la vista previa y para exportar (lo que ves es lo que se exporta).
 */
import { durClip, duracionProyecto, finClip, type Animacion, type Clip, type Filtros, type Medio, type PistaId, type Proyecto } from "./tipos";

const ORDEN: PistaId[] = ["principal", "superposicion", "texto", "texto2"]; // de abajo hacia arriba
const ANIM = 0.45; // duración de las animaciones de entrada y salida (s)
const lim = (k: number) => Math.min(1, Math.max(0, k));
const suave = (k: number) => 1 - Math.pow(1 - lim(k), 3);
const suaveIO = (k: number) => { k = lim(k); return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2; };
const rebasa = (k: number) => { k = lim(k); const c = 1.70158; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); };
function rebote(k: number) {
  k = lim(k);
  const n = 7.5625, d = 2.75;
  if (k < 1 / d) return n * k * k;
  if (k < 2 / d) return n * (k -= 1.5 / d) * k + 0.75;
  if (k < 2.5 / d) return n * (k -= 2.25 / d) * k + 0.9375;
  return n * (k -= 2.625 / d) * k + 0.984375;
}

export type Caja = { cx: number; cy: number; w: number; h: number; rot: number };
/** Ajustes extra que aplica una transición sobre un clip. */
type Ajuste = { alpha?: number; dx?: number; dy?: number; esc?: number; rot?: number; blur?: number; corte?: [number, number] };

export function factorFundido(c: Clip, t: number): number {
  const dt = t - c.pos;
  const df = finClip(c) - t;
  let f = 1;
  if (c.fadeIn > 0 && dt < c.fadeIn) f = Math.min(f, dt / c.fadeIn);
  if (c.fadeOut > 0 && df < c.fadeOut) f = Math.min(f, df / c.fadeOut);
  return lim(f);
}

/** Dibuja un texto centrado en el origen. `visible` (0..1) muestra solo una parte de las letras (efecto máquina de escribir). */
export function dibujarTexto(ctx: CanvasRenderingContext2D, c: Clip, H: number, escala: number, visible = 1): { w: number; h: number } {
  const s = c.texto!;
  const px = Math.max(4, (s.tamano / 100) * H * escala);
  ctx.font = `${s.negrita ? 800 : 500} ${px}px "${s.fuente}", system-ui, sans-serif`;
  const lineas = (s.contenido || " ").split("\n");
  const alto = px * 1.18;
  const w = Math.max(...lineas.map((l) => ctx.measureText(l).width), px * 0.5);
  const h = alto * lineas.length;
  const pad = px * 0.38;
  if (s.fondo) {
    ctx.fillStyle = s.fondo;
    ctx.beginPath();
    ctx.roundRect(-w / 2 - pad, -h / 2 - pad * 0.55, w + pad * 2, h + pad * 1.1, px * 0.28);
    ctx.fill();
  }
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.textAlign = s.alineacion;
  const total = lineas.reduce((n, l) => n + [...l].length, 0);
  let quedan = visible >= 1 ? Infinity : Math.ceil(total * lim(visible));
  lineas.forEach((l, i) => {
    if (quedan <= 0) return;
    const letras = [...l];
    const texto = letras.length > quedan ? letras.slice(0, quedan).join("") : l;
    quedan -= letras.length;
    const y = -h / 2 + alto * (i + 0.5);
    // con alineación al centro y texto parcial, se ancla a la izquierda para que no "baile"
    let x = s.alineacion === "left" ? -w / 2 : s.alineacion === "right" ? w / 2 : 0;
    if (texto !== l && s.alineacion === "center") { ctx.textAlign = "left"; x = -ctx.measureText(l).width / 2; }
    if (s.contorno) {
      ctx.lineWidth = px * 0.14;
      ctx.strokeStyle = s.contorno;
      ctx.strokeText(texto, x, y);
    }
    ctx.fillStyle = s.color;
    ctx.fillText(texto, x, y);
    ctx.textAlign = s.alineacion;
  });
  return { w: w + pad * 2, h: h + pad * 1.1 };
}

function filtroCanvas(f: Filtros, escalaBlur: number, extraBlur = 0): string {
  const partes: string[] = [];
  if (f.brillo !== 1) partes.push(`brightness(${f.brillo})`);
  if (f.contraste !== 1) partes.push(`contrast(${f.contraste})`);
  if (f.saturacion !== 1) partes.push(`saturate(${f.saturacion})`);
  if (f.tono) partes.push(`hue-rotate(${f.tono}deg)`);
  const blur = f.desenfoque * escalaBlur + extraBlur;
  if (blur > 0.05) partes.push(`blur(${blur.toFixed(1)}px)`);
  return partes.join(" ") || "none";
}

export class Motor {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  proyecto: Proyecto | null = null;
  t = 0;
  reproduciendo = false;
  seleccion: string | null = null;
  readonly cajas = new Map<string, Caja>();
  private orden: string[] = [];
  private reloj = 0;
  private tInicio = 0;
  private raf = 0;
  private elementos = new Map<string, { el: HTMLMediaElement; url: string }>();
  private imagenes = new Map<string, HTMLImageElement>();
  private oyentes = new Set<(t: number) => void>();
  onFin: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement, private opciones: { silencio?: boolean; guias?: boolean } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false })!;
  }

  suscribir(f: (t: number) => void) {
    this.oyentes.add(f);
    return () => { this.oyentes.delete(f); };
  }
  private emitir() { this.oyentes.forEach((f) => f(this.t)); }

  get duracion() { return this.proyecto ? duracionProyecto(this.proyecto) : 0; }
  private medio(id: string | null): Medio | undefined { return this.proyecto?.medios.find((m) => m.id === id); }

  setProyecto(p: Proyecto) {
    this.proyecto = p;
    const vivos = new Set<string>();
    for (const c of p.clips) {
      const m = this.medio(c.medioId);
      if (!m) continue;
      if (c.tipo === "imagen" && !this.imagenes.has(m.id)) {
        const img = new Image();
        img.src = m.url;
        img.onload = () => { if (!this.reproduciendo) this.dibujar(); };
        this.imagenes.set(m.id, img);
      }
      if (c.tipo !== "video" && c.tipo !== "audio") continue;
      vivos.add(c.id);
      const actual = this.elementos.get(c.id);
      if (actual && actual.url === m.url) continue;
      actual?.el.pause();
      const el: HTMLMediaElement = c.tipo === "video" ? document.createElement("video") : document.createElement("audio");
      el.preload = "auto";
      (el as HTMLVideoElement).playsInline = true;
      (el as HTMLMediaElement & { preservesPitch?: boolean }).preservesPitch = false; // igual que en la exportación
      el.muted = !!this.opciones.silencio;
      el.src = m.url;
      el.addEventListener("seeked", () => { if (!this.reproduciendo) this.dibujar(); });
      el.addEventListener("loadeddata", () => { if (!this.reproduciendo) { this.sincronizar(false); this.dibujar(); } });
      this.elementos.set(c.id, { el, url: m.url });
    }
    for (const [id, { el }] of this.elementos) {
      if (!vivos.has(id)) {
        el.pause();
        el.removeAttribute("src");
        el.load();
        this.elementos.delete(id);
      }
    }
    if (this.t > this.duracion) this.t = this.duracion;
    if (!this.reproduciendo) { this.sincronizar(false); this.dibujar(); }
  }

  /** Espera a que todos los videos, audios e imágenes estén listos (para exportar sin cortes). */
  async precargar(ms = 20000) {
    const espera = [...this.elementos.values()].map(({ el }) =>
      el.readyState >= 3 ? Promise.resolve() : new Promise<void>((ok) => { el.addEventListener("canplaythrough", () => ok(), { once: true }); el.addEventListener("error", () => ok(), { once: true }); }),
    );
    const imgs = [...this.imagenes.values()].map((i) => i.decode().catch(() => {}));
    await Promise.race([Promise.all([...espera, ...imgs]), new Promise((r) => setTimeout(r, ms))]);
  }

  play() {
    if (!this.proyecto || this.reproduciendo) return;
    if (this.t >= this.duracion - 0.01) this.t = 0;
    this.reproduciendo = true;
    this.reloj = performance.now();
    this.tInicio = this.t;
    const ciclo = () => {
      if (!this.reproduciendo) return;
      this.t = this.tInicio + (performance.now() - this.reloj) / 1000;
      if (this.t >= this.duracion) {
        this.t = this.duracion;
        this.pause();
        this.dibujar();
        this.onFin?.();
        return;
      }
      this.sincronizar(true);
      this.dibujar();
      this.emitir();
      this.raf = requestAnimationFrame(ciclo);
    };
    this.raf = requestAnimationFrame(ciclo);
  }

  pause() {
    this.reproduciendo = false;
    cancelAnimationFrame(this.raf);
    this.elementos.forEach(({ el }) => el.pause());
    this.emitir();
  }

  alternar() { if (this.reproduciendo) this.pause(); else this.play(); }

  seek(t: number) {
    this.t = Math.max(0, Math.min(t, this.duracion));
    this.tInicio = this.t;
    this.reloj = performance.now();
    this.sincronizar(this.reproduciendo);
    this.dibujar();
    this.emitir();
  }

  private sincronizar(reproduciendo: boolean) {
    if (!this.proyecto) return;
    for (const c of this.proyecto.clips) {
      const e = this.elementos.get(c.id);
      if (!e) continue;
      const el = e.el;
      const fin = finClip(c);
      const activo = this.t >= c.pos && this.t < fin;
      const local = c.entrada + (this.t - c.pos) * c.velocidad;
      if (activo) {
        el.playbackRate = Math.max(0.0625, Math.min(16, c.velocidad));
        el.muted = !!this.opciones.silencio || c.silenciado;
        el.volume = Math.max(0, Math.min(1, c.volumen * factorFundido(c, this.t)));
        if (reproduciendo) {
          if (el.paused) {
            el.currentTime = local;
            el.play().catch(() => {});
          } else if (Math.abs(el.currentTime - local) > 0.3) {
            el.currentTime = local;
          }
        } else {
          if (!el.paused) el.pause();
          if (Math.abs(el.currentTime - local) > 0.03) el.currentTime = local;
        }
      } else {
        if (!el.paused) el.pause();
        // el que viene en menos de 1,5 s se deja listo en su punto de entrada para que arranque sin salto
        if (this.t < c.pos && c.pos - this.t < 1.5 && Math.abs(el.currentTime - c.entrada) > 0.1) el.currentTime = c.entrada;
        // el que acaba de terminar se deja en su último fotograma (lo usan las transiciones)
        else if (this.t >= fin && this.t - fin < 1.5 && Math.abs(el.currentTime - (c.salida - 0.04)) > 0.1) el.currentTime = Math.max(c.entrada, c.salida - 0.04);
      }
    }
  }

  private fuenteDe(c: Clip): { fuente: CanvasImageSource; sw: number; sh: number; listo: boolean } | null {
    const m = this.medio(c.medioId);
    if (c.tipo === "video") {
      const v = this.elementos.get(c.id)?.el as HTMLVideoElement | undefined;
      if (!v) return null;
      const sw = v.videoWidth || m?.ancho || 0, sh = v.videoHeight || m?.alto || 0;
      return sw && sh ? { fuente: v, sw, sh, listo: v.readyState >= 2 } : null;
    }
    if (c.tipo === "imagen" && m) {
      const img = this.imagenes.get(m.id);
      return img && m.ancho && m.alto ? { fuente: img, sw: m.ancho, sh: m.alto, listo: img.complete && img.naturalWidth > 0 } : null;
    }
    return null;
  }

  dibujar() {
    const { ctx, canvas } = this;
    const W = canvas.width, H = canvas.height;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.filter = "none";
    const fondo = this.proyecto?.fondo || "#000";
    ctx.fillStyle = fondo === "desenfoque" ? "#000" : fondo;
    ctx.fillRect(0, 0, W, H);
    this.cajas.clear();
    this.orden = [];
    if (this.proyecto) {
      if (fondo === "desenfoque") this.dibujarFondo(W, H);
      for (const pista of ORDEN) {
        if (pista === "principal") { this.dibujarPrincipal(W, H); continue; }
        const activos = this.proyecto.clips.filter((c) => c.pista === pista && this.t >= c.pos && this.t < finClip(c)).sort((a, b) => a.pos - b.pos);
        for (const c of activos) this.dibujarClip(c, W, H);
      }
      if (this.opciones.guias && this.seleccion) this.dibujarSeleccion(W, H);
    }
    ctx.restore();
  }

  /** Fondo tipo CapCut: el mismo video principal, ampliado y desenfocado, rellenando los bordes. */
  private dibujarFondo(W: number, H: number) {
    const c = this.proyecto!.clips.find((x) => x.pista === "principal" && this.t >= x.pos && this.t < finClip(x));
    const f = c && this.fuenteDe(c);
    if (!f || !f.listo) return;
    const s = Math.max(W / f.sw, H / f.sh) * 1.12;
    const { ctx } = this;
    ctx.save();
    ctx.filter = `blur(${Math.round(Math.min(W, H) / 18)}px) brightness(0.72)`;
    ctx.drawImage(f.fuente, (W - f.sw * s) / 2, (H - f.sh * s) / 2, f.sw * s, f.sh * s);
    ctx.restore();
  }

  /** Pista principal: si el cabezal está dentro de una transición, dibuja los dos clips mezclados. */
  private dibujarPrincipal(W: number, H: number) {
    const lista = this.proyecto!.clips.filter((c) => c.pista === "principal").sort((a, b) => a.pos - b.pos);
    for (let i = 1; i < lista.length; i++) {
      const A = lista[i - 1], B = lista[i];
      if (B.transicion === "ninguna" || Math.abs(finClip(A) - B.pos) > 0.02) continue;
      const d = Math.min(B.durTransicion, durClip(A), durClip(B));
      const ini = B.pos - d / 2;
      if (d > 0.05 && this.t >= ini && this.t < B.pos + d / 2) {
        this.dibujarTransicion(A, B, (this.t - ini) / d, W, H);
        for (const c of lista) if (c !== A && c !== B && this.t >= c.pos && this.t < finClip(c)) this.dibujarClip(c, W, H);
        return;
      }
    }
    for (const c of lista) if (this.t >= c.pos && this.t < finClip(c)) this.dibujarClip(c, W, H);
  }

  private dibujarTransicion(A: Clip, B: Clip, k: number, W: number, H: number) {
    const e = suaveIO(k);
    const blur = Math.min(W, H) / 22;
    const capa = (color: string, a: number) => {
      const { ctx } = this;
      ctx.save();
      ctx.globalAlpha = lim(a);
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    };
    switch (B.transicion) {
      case "fundido": this.dibujarClip(A, W, H); this.dibujarClip(B, W, H, { alpha: e }); break;
      case "negro":
      case "blanco":
        this.dibujarClip(k < 0.5 ? A : B, W, H);
        capa(B.transicion === "negro" ? "#000" : "#fff", 1 - Math.abs(2 * k - 1));
        break;
      case "deslizar": this.dibujarClip(A, W, H, { dx: -e * W }); this.dibujarClip(B, W, H, { dx: (1 - e) * W }); break;
      case "subir": this.dibujarClip(A, W, H, { dy: -e * H }); this.dibujarClip(B, W, H, { dy: (1 - e) * H }); break;
      case "zoom": this.dibujarClip(A, W, H, { esc: 1 + e * 0.6 }); this.dibujarClip(B, W, H, { alpha: e, esc: 1.35 - 0.35 * e }); break;
      case "desenfoque": this.dibujarClip(k < 0.5 ? A : B, W, H, { blur: (1 - Math.abs(2 * k - 1)) * blur }); break;
      case "giro": this.dibujarClip(A, W, H, { rot: e * 30, esc: 1 - 0.3 * e }); this.dibujarClip(B, W, H, { alpha: e, rot: -(1 - e) * 30, esc: 0.7 + 0.3 * e }); break;
      case "barrido": this.dibujarClip(A, W, H); this.dibujarClip(B, W, H, { corte: [0, e * W] }); break;
      default: this.dibujarClip(k < 0.5 ? A : B, W, H);
    }
  }

  private dibujarClip(c: Clip, W: number, H: number, aj: Ajuste = {}) {
    const { ctx } = this;
    const t = this.t;
    const dur = durClip(c);
    const dt = t - c.pos;
    const df = finClip(c) - t;
    let alpha = c.opacidad * factorFundido(c, t) * (aj.alpha ?? 1);
    let esc = c.escala * (aj.esc ?? 1);
    let dx = aj.dx ?? 0, dy = aj.dy ?? 0;
    let visible = 1;
    const anim = (tipo: Animacion, k: number) => {
      if (tipo === "ninguna") return;
      const e = suave(k);
      switch (tipo) {
        case "subir": alpha *= e; dy += (1 - e) * 0.06 * H; break;
        case "zoom": alpha *= e; esc *= 0.7 + 0.3 * e; break;
        case "izquierda": alpha *= e; dx -= (1 - e) * 0.35 * W; break;
        case "pop": alpha *= lim(k * 3); esc *= Math.max(0.01, rebasa(k)); break;
        case "rebote": alpha *= lim(k * 4); dy -= (1 - rebote(k)) * 0.18 * H; break;
        case "maquina": if (c.tipo === "texto") visible = Math.min(visible, lim(k)); else alpha *= e; break;
        default: alpha *= e;
      }
    };
    const durAnim = (tipo: Animacion) => (tipo === "maquina" ? Math.min(1.6, dur * 0.6) : tipo === "rebote" ? Math.min(0.8, dur / 2) : Math.min(ANIM, dur / 2));
    const dEnt = durAnim(c.animEntrada), dSal = durAnim(c.animSalida);
    if (dt < dEnt) anim(c.animEntrada, dt / dEnt);
    if (df < dSal && c.animSalida !== "maquina") anim(c.animSalida, df / dSal);
    // efectos de movimiento durante todo el clip
    const p = dur > 0 ? lim(dt / dur) : 0;
    switch (c.efecto) {
      case "acercar": esc *= 1 + 0.18 * p; break;
      case "alejar": esc *= 1.18 - 0.18 * p; break;
      case "paneo-izq": esc *= 1.15; dx += (0.5 - p) * 0.12 * W; break;
      case "paneo-der": esc *= 1.15; dx -= (0.5 - p) * 0.12 * W; break;
      case "sacudir": dx += Math.sin(t * 47) * 0.009 * W; dy += Math.cos(t * 39) * 0.009 * H; break;
      case "pulso": esc *= 1 + 0.04 * Math.sin(t * Math.PI * 4); break;
    }
    if (alpha <= 0.001) return;

    const cx = W / 2 + c.x * W + dx;
    const cy = H / 2 + c.y * H + dy;
    const rot = c.rotacion + (aj.rot ?? 0);
    ctx.save();
    if (aj.corte) {
      ctx.beginPath();
      ctx.rect(aj.corte[0], 0, Math.max(0, aj.corte[1] - aj.corte[0]), H);
      ctx.clip();
    }
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.translate(cx, cy);
    ctx.rotate((rot * Math.PI) / 180);
    if (c.volteoH || c.volteoV) ctx.scale(c.volteoH ? -1 : 1, c.volteoV ? -1 : 1);
    let caja: { w: number; h: number } | null = null;
    if (c.tipo === "texto" && c.texto) {
      if (aj.blur) ctx.filter = `blur(${aj.blur.toFixed(1)}px)`;
      caja = dibujarTexto(ctx, c, H, esc, visible);
    } else {
      const f = this.fuenteDe(c);
      if (f) {
        const r = c.recorte;
        const sx = f.sw * r.izq, sy = f.sh * r.arr;
        const cw = Math.max(1, f.sw * (1 - r.izq - r.der)), ch = Math.max(1, f.sh * (1 - r.arr - r.abj));
        const s = c.encaje === "llenar" ? Math.max(W / cw, H / ch) : Math.min(W / cw, H / ch);
        const dw = cw * s * esc, dh = ch * s * esc;
        ctx.filter = filtroCanvas(c.filtros, W / 540, aj.blur ?? 0);
        if (f.listo) ctx.drawImage(f.fuente, sx, sy, cw, ch, -dw / 2, -dh / 2, dw, dh);
        caja = { w: dw, h: dh };
      }
    }
    ctx.restore();
    if (caja) {
      this.cajas.set(c.id, { cx, cy, w: caja.w, h: caja.h, rot });
      this.orden.push(c.id);
    }
  }

  private dibujarSeleccion(W: number, H: number) {
    const b = this.cajas.get(this.seleccion!);
    if (!b) return;
    const { ctx } = this;
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.translate(b.cx, b.cy);
    ctx.rotate((b.rot * Math.PI) / 180);
    const g = Math.max(2, Math.round(Math.min(W, H) / 300));
    ctx.lineWidth = g;
    ctx.strokeStyle = "#ffffff";
    ctx.setLineDash([g * 4, g * 3]);
    ctx.strokeRect(-b.w / 2, -b.h / 2, b.w, b.h);
    ctx.setLineDash([]);
    ctx.fillStyle = "#ec4899";
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect((x * b.w) / 2 - g * 2.5, (y * b.h) / 2 - g * 2.5, g * 5, g * 5);
    ctx.restore();
  }

  /** El clip visible más arriba en un punto del lienzo (para seleccionar y mover con el ratón). */
  clipEn(x: number, y: number): string | null {
    for (let i = this.orden.length - 1; i >= 0; i--) {
      const id = this.orden[i];
      const b = this.cajas.get(id)!;
      const r = (-b.rot * Math.PI) / 180;
      const dx = x - b.cx, dy = y - b.cy;
      const lx = dx * Math.cos(r) - dy * Math.sin(r);
      const ly = dx * Math.sin(r) + dy * Math.cos(r);
      if (Math.abs(lx) <= b.w / 2 && Math.abs(ly) <= b.h / 2) return id;
    }
    return null;
  }

  destruir() {
    this.pause();
    this.oyentes.clear();
    this.elementos.forEach(({ el }) => { el.removeAttribute("src"); el.load(); });
    this.elementos.clear();
    this.imagenes.clear();
  }
}

export const duracionDe = durClip;
