/**
 * Worker del sitio: recibe el formulario en /api/f y deja que Cloudflare sirva todo lo demás desde su red.
 *
 * Protecciones:
 *  - Cloudflare Turnstile (si defines TURNSTILE_SECRET) y trampa invisible para robots.
 *  - Límite de envíos por visitante (guardado como huella, nunca la IP en claro).
 *  - Solo se aceptan campos conocidos, con tamaño máximo.
 *
 * Cada contacto se guarda en D1 y se reenvía, firmado con HMAC, al panel de Pincel IA.
 * Si el panel no responde, un cron lo reintenta cada 15 minutos: no se pierde ningún contacto.
 */

const CAMPOS = ["nombre", "telefono", "correo", "ciudad", "direccion", "notas", "oferta", "pedido", "total"];
const EXTRAS = ["_url", "_ref", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "ttclid", "gclid"];
const MAX_CUERPO = 16 * 1024;
const MAX_POR_10_MIN = 6;

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra },
  });

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

async function sha256(texto) {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto)));
}

async function hmac(secreto, texto) {
  const clave = await crypto.subtle.importKey("raw", new TextEncoder().encode(secreto), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", clave, new TextEncoder().encode(texto)));
}

function limpiar(crudo) {
  const datos = {};
  for (const k of [...CAMPOS, ...EXTRAS]) {
    const v = crudo[k];
    if (typeof v === "string" && v.trim()) {
      datos[k] = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim().slice(0, k === "pedido" ? 2000 : CAMPOS.includes(k) ? 500 : 300);
    }
  }
  return datos;
}

function validar(datos) {
  if (datos.telefono) {
    const n = datos.telefono.replace(/\D/g, "");
    if (n.length < 7 || n.length > 15) return "Escribe un número de celular válido.";
  }
  if (datos.correo && !/^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,20}$/.test(datos.correo)) return "Escribe un correo válido.";
  if (datos.nombre && datos.nombre.length < 2) return "Escribe tu nombre.";
  if (!datos.telefono && !datos.correo) return "Déjanos un celular o un correo para contactarte.";
  return null;
}

async function verificarTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true; // sin clave configurada, no se exige
  if (!token) return false;
  const cuerpo = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token });
  if (ip) cuerpo.set("remoteip", ip);
  try {
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: cuerpo });
    const j = await r.json();
    return Boolean(j.success);
  } catch {
    return false;
  }
}

async function reenviar(env, fila) {
  if (!env.PINCEL_WEBHOOK || !env.PINCEL_SECRET) return false;
  const cuerpo = JSON.stringify({
    id: fila.id, ts: Math.floor(Date.now() / 1000), datos: JSON.parse(fila.datos),
    meta: { pais: fila.pais || "", ciudad: fila.ciudad || "" },
  });
  try {
    const r = await fetch(env.PINCEL_WEBHOOK, {
      method: "POST",
      headers: { "content-type": "application/json", "x-pincel-firma": "sha256=" + (await hmac(env.PINCEL_SECRET, cuerpo)) },
      body: cuerpo,
    });
    if (r.ok && env.DB) await env.DB.prepare("UPDATE envios SET reenviado = 1 WHERE id = ?").bind(fila.id).run();
    return r.ok;
  } catch {
    return false;
  }
}

async function recibir(request, env, ctx) {
  const largo = Number(request.headers.get("content-length") || 0);
  if (largo > MAX_CUERPO) return json({ error: "Solicitud demasiado grande." }, 413);
  const tipo = request.headers.get("content-type") || "";
  if (!tipo.includes("application/json")) return json({ error: "Formato no admitido." }, 415);

  let crudo;
  try {
    const texto = await request.text();
    if (texto.length > MAX_CUERPO) return json({ error: "Solicitud demasiado grande." }, 413);
    crudo = JSON.parse(texto);
  } catch {
    return json({ error: "Solicitud inválida." }, 400);
  }
  if (!crudo || typeof crudo !== "object" || Array.isArray(crudo)) return json({ error: "Solicitud inválida." }, 400);

  // Robots: la trampa visible solo para ellos, o un formulario enviado en menos de un segundo. Se les responde "ok".
  if ((typeof crudo._web === "string" && crudo._web) || Number(crudo._t) < 1) return json({ ok: true });

  const ip = request.headers.get("cf-connecting-ip") || "";
  if (!(await verificarTurnstile(env, crudo["cf-turnstile-response"], ip))) {
    return json({ error: "No pudimos verificar que eres una persona. Inténtalo de nuevo." }, 400);
  }

  const datos = limpiar(crudo);
  const problema = validar(datos);
  if (problema) return json({ error: problema }, 400);

  const huella = (await sha256(`${env.SITIO_ID || ""}|${ip}`)).slice(0, 24);
  const cf = request.cf || {};
  const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  const fila = { id, creado: new Date().toISOString(), datos: JSON.stringify(datos), pais: cf.country || "", ciudad: cf.city || "" };

  if (env.DB) {
    const desde = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM envios WHERE ip_hash = ? AND creado >= ?").bind(huella, desde).first()) || { n: 0 };
    if (n >= MAX_POR_10_MIN) return json({ error: "Demasiados intentos. Espera unos minutos." }, 429);
    await env.DB.prepare("INSERT INTO envios (id, creado, datos, ip_hash, pais, ciudad, reenviado) VALUES (?,?,?,?,?,?,0)")
      .bind(fila.id, fila.creado, fila.datos, huella, fila.pais, fila.ciudad)
      .run();
  } else if (!env.PINCEL_WEBHOOK) {
    return json({ error: "El formulario no está configurado." }, 500);
  }

  ctx.waitUntil(reenviar(env, fila)); // responde ya; el aviso al panel sigue en segundo plano
  return json({ ok: true, id });
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/f") {
      if (request.method !== "POST") return json({ error: "Método no permitido." }, 405, { allow: "POST" });
      return recibir(request, env, ctx);
    }
    if (pathname.startsWith("/api/")) return json({ error: "No encontrado." }, 404);
    return env.ASSETS.fetch(request);
  },

  // Reintenta cada 15 minutos los contactos que el panel aún no recibió.
  async scheduled(_evento, env, ctx) {
    if (!env.DB) return;
    const desde = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const { results } = await env.DB.prepare("SELECT * FROM envios WHERE reenviado = 0 AND creado >= ? ORDER BY creado LIMIT 50").bind(desde).all();
    ctx.waitUntil(Promise.all((results || []).map((f) => reenviar(env, f))));
  },
};
