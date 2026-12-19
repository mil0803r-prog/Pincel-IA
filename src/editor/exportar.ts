/** Exportar: mezcla de audio (exacta, fuera de tiempo real), video MP4/WebM y audio WAV. */
import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output, canEncodeAudio, canEncodeVideo } from "mediabunny";
import { bufferDe, sinExtension, wavDe } from "./medios";
import { Motor } from "./motor";
import { duracionProyecto, finClip, FORMATOS, type Proyecto } from "./tipos";

/**
 * Nombre del archivo exportado: el del primer archivo que se importó y se usa en el video (pista principal primero),
 * sin la extensión original. Si no hay ninguno, el nombre del proyecto.
 */
export function nombreBase(p: Proyecto): string {
  const usados = p.clips
    .filter((c) => c.medioId && (c.tipo === "video" || c.tipo === "imagen" || c.tipo === "audio"))
    .sort((a, b) => Number(b.pista === "principal") - Number(a.pista === "principal") || a.pos - b.pos);
  const medio = usados.map((c) => p.medios.find((m) => m.id === c.medioId)).find(Boolean);
  const base = medio ? sinExtension(medio.nombre) : p.nombre;
  // fuera los caracteres que ningún sistema de archivos admite
  return base.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim().slice(0, 120) || "video";
}

/** Mezcla todas las pistas con audio (videos sin silenciar y audios) respetando volumen, fundidos, velocidad y recortes. */
export async function mezclarAudio(p: Proyecto, sr = 48000): Promise<AudioBuffer | null> {
  const dur = duracionProyecto(p);
  if (dur <= 0) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  let algo = false;
  for (const c of p.clips) {
    if (c.tipo !== "video" && c.tipo !== "audio") continue;
    if (c.silenciado || c.volumen <= 0) continue;
    const m = p.medios.find((x) => x.id === c.medioId);
    if (!m || !m.tieneAudio) continue;
    const b = await bufferDe(m);
    if (!b) continue;
    const fin = finClip(c);
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = c.velocidad;
    const g = ctx.createGain();
    const v = c.volumen;
    if (c.fadeIn > 0) {
      g.gain.setValueAtTime(0, c.pos);
      g.gain.linearRampToValueAtTime(v, c.pos + c.fadeIn);
    } else {
      g.gain.setValueAtTime(v, c.pos);
    }
    if (c.fadeOut > 0) {
      g.gain.setValueAtTime(v, Math.max(c.pos, fin - c.fadeOut));
      g.gain.linearRampToValueAtTime(0, fin);
    }
    src.connect(g).connect(ctx.destination);
    src.start(c.pos, c.entrada, Math.max(0.01, c.salida - c.entrada));
    algo = true;
  }
  if (!algo) return null;
  return ctx.startRendering();
}

export async function exportarAudio(p: Proyecto): Promise<Blob> {
  const b = await mezclarAudio(p);
  if (!b) throw new Error("El proyecto no tiene audio para exportar.");
  return wavDe(b);
}

export type Calidad = 720 | 1080;

/** MP4 de verdad (H.264 + AAC) con WebCodecs; si el navegador no lo tiene, se graba con MediaRecorder como antes. */
const hayWebCodecs = () => typeof VideoEncoder !== "undefined" && typeof VideoFrame !== "undefined" && typeof AudioEncoder !== "undefined";

const TIPOS_GRABADO = [
  { mime: "video/mp4;codecs=avc1.42E01E,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4;codecs=avc1,mp4a.40.2", ext: "mp4" },
  { mime: "video/mp4", ext: "mp4" },
  { mime: "video/webm;codecs=vp9,opus", ext: "webm" },
  { mime: "video/webm;codecs=vp8,opus", ext: "webm" },
  { mime: "video/webm", ext: "webm" },
];
const tipoGrabado = () => TIPOS_GRABADO.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t.mime)) ?? null;
export const formatoSalida = () => (hayWebCodecs() ? { mime: "video/mp4", ext: "mp4" } : tipoGrabado());

export function medidasSalida(p: Proyecto, calidad: Calidad) {
  const f = FORMATOS[p.formato];
  const k = calidad / Math.min(f.ancho, f.alto);
  const par = (n: number) => Math.round((n * k) / 2) * 2; // los códecs piden medidas pares
  return { ancho: par(f.ancho), alto: par(f.alto) };
}

const bitrateVideo = (calidad: Calidad, fps: number) => Math.round((calidad >= 1080 ? 10_000_000 : 6_000_000) * (fps > 30 ? 1.5 : 1));

/**
 * Exporta el proyecto a un MP4 completo (cabecera al inicio, duración exacta, se puede adelantar) que abre cualquier reproductor.
 * La línea de tiempo se reproduce en un lienzo oculto y cada fotograma se codifica con la hora exacta del proyecto;
 * el audio se mezcla aparte (rápido) y se escribe sincronizado. Devuelve null si este navegador no puede codificar H.264.
 */
async function exportarMp4(
  p: Proyecto, calidad: Calidad, onProgreso: (fraccion: number) => void, senal: AbortSignal, fps: number,
): Promise<{ blob: Blob; ext: string } | null> {
  const dur = duracionProyecto(p);
  const { ancho, alto } = medidasSalida(p, calidad);
  const bitrate = bitrateVideo(calidad, fps);
  if (!(await canEncodeVideo("avc", { width: ancho, height: alto, bitrate }).catch(() => false))) return null;

  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const motor = new Motor(lienzo, { silencio: true });
  motor.setProyecto(p);
  await motor.precargar();
  motor.seek(0);

  const mezcla = await mezclarAudio(p);
  // AAC es lo más compatible; si el navegador no lo codifica, Opus dentro del mismo MP4 (sigue siendo un archivo completo)
  const opcionesAudio = { numberOfChannels: 2, sampleRate: 48000, bitrate: 192_000 };
  const codecAudio = !mezcla ? null : (await canEncodeAudio("aac", opcionesAudio).catch(() => false)) ? "aac" : (await canEncodeAudio("opus", opcionesAudio).catch(() => false)) ? "opus" : undefined;
  if (codecAudio === undefined) { motor.destruir(); return null; }

  const salida = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const fuenteVideo = new CanvasSource(lienzo, { codec: "avc", bitrate, keyFrameInterval: 2 });
  salida.addVideoTrack(fuenteVideo, { frameRate: fps });
  const fuenteAudio = mezcla && codecAudio ? new AudioBufferSource({ codec: codecAudio, bitrate: 192_000 }) : null;
  if (fuenteAudio) salida.addAudioTrack(fuenteAudio);
  await salida.start();
  const audioListo = fuenteAudio && mezcla ? fuenteAudio.add(mezcla) : Promise.resolve(); // sin esperar: se intercala con el video

  const paso = 1 / fps;
  let siguiente = 0;
  const pendientes: Promise<void>[] = [];
  let fallo: Error | null = null;
  const agregar = () => {
    pendientes.push(fuenteVideo.add(siguiente, paso).catch((e) => { fallo = e as Error; }));
    siguiente += paso;
  };
  agregar(); // fotograma en t = 0

  let fin!: () => void;
  const terminado = new Promise<void>((ok) => { fin = ok; });
  // fotograma constante: si un ciclo se atrasa, se repite el último en vez de comprimir el tiempo
  const quitar = motor.suscribir((t) => {
    onProgreso(Math.min(1, t / dur));
    while (siguiente <= t + 1e-6 && siguiente < dur - 1e-6) agregar();
  });
  motor.onFin = () => { while (siguiente < dur - 1e-6) agregar(); fin(); };
  const abortar = () => { motor.pause(); fin(); };
  senal.addEventListener("abort", abortar, { once: true });

  motor.play();
  await terminado;
  senal.removeEventListener("abort", abortar);
  quitar();
  motor.destruir();

  if (senal.aborted) {
    await salida.cancel().catch(() => {});
    throw new DOMException("Exportación cancelada", "AbortError");
  }
  await Promise.all(pendientes);
  fuenteVideo.close();
  fuenteAudio?.close();
  await audioListo;
  if (fallo) { await salida.cancel().catch(() => {}); throw new Error("No se pudo codificar el video: " + (fallo as Error).message); }
  await salida.finalize();
  const datos = (salida.target as BufferTarget).buffer;
  if (!datos || datos.byteLength < 1000) throw new Error("La exportación salió vacía. Inténtalo de nuevo.");
  onProgreso(1);
  return { blob: new Blob([datos], { type: "video/mp4" }), ext: "mp4" };
}

/** Respaldo para navegadores sin WebCodecs: graba el lienzo en tiempo real (puede no abrir en todos los reproductores). */
async function exportarGrabado(
  p: Proyecto, calidad: Calidad, onProgreso: (fraccion: number) => void, senal: AbortSignal, fps: number,
): Promise<{ blob: Blob; ext: string }> {
  const salida = tipoGrabado();
  if (!salida) throw new Error("Este navegador no puede exportar video. Usa Chrome o Edge en una computadora.");
  const dur = duracionProyecto(p);
  const { ancho, alto } = medidasSalida(p, calidad);
  const lienzo = document.createElement("canvas");
  lienzo.width = ancho;
  lienzo.height = alto;
  const motor = new Motor(lienzo, { silencio: true });
  motor.setProyecto(p);
  await motor.precargar();
  motor.seek(0);

  const mezcla = await mezclarAudio(p);
  const ac = new AudioContext();
  await ac.resume().catch(() => {});
  const destino = ac.createMediaStreamDestination();
  const stream = lienzo.captureStream(fps);
  let fuente: AudioBufferSourceNode | null = null;
  if (mezcla) {
    fuente = ac.createBufferSource();
    fuente.buffer = mezcla;
    fuente.connect(destino);
    destino.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
  }
  const rec = new MediaRecorder(stream, { mimeType: salida.mime, videoBitsPerSecond: bitrateVideo(calidad, fps), audioBitsPerSecond: 192_000 });
  const trozos: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) trozos.push(e.data); };
  const terminado = new Promise<void>((ok) => { rec.onstop = () => ok(); });

  const quitar = motor.suscribir((t) => onProgreso(Math.min(1, t / dur)));
  const abortar = () => { motor.pause(); if (rec.state !== "inactive") rec.stop(); };
  senal.addEventListener("abort", abortar, { once: true });
  motor.onFin = () => { setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, 250); };

  rec.start(250);
  fuente?.start();
  motor.play();
  await terminado;
  senal.removeEventListener("abort", abortar);
  quitar();
  motor.destruir();
  stream.getTracks().forEach((t) => t.stop());
  ac.close().catch(() => {});
  if (senal.aborted) throw new DOMException("Exportación cancelada", "AbortError");
  onProgreso(1);
  return { blob: new Blob(trozos, { type: salida.mime.split(";")[0] }), ext: salida.ext };
}

export async function exportarVideo(
  p: Proyecto, calidad: Calidad, onProgreso: (fraccion: number) => void, senal: AbortSignal, fps = 30,
): Promise<{ blob: Blob; ext: string }> {
  if (!formatoSalida()) throw new Error("Este navegador no puede exportar video. Usa Chrome o Edge en una computadora.");
  if (duracionProyecto(p) <= 0) throw new Error("La línea de tiempo está vacía.");
  if (hayWebCodecs()) {
    const mp4 = await exportarMp4(p, calidad, onProgreso, senal, fps);
    if (mp4) return mp4;
  }
  return exportarGrabado(p, calidad, onProgreso, senal, fps);
}
