/**
 * Worker del sitio: recibe el formulario en /api/f y deja que Cloudflare sirva todo lo demás desde su red.
 *
 * Protecciones:
 *  - Cloudflare Turnstile (si defines TURNSTILE_SECRET) y trampa invisible para robots.
 *  - Límite de envíos por visitante (guardado como huella, nunca la IP en claro).
 *  - Solo se aceptan campos conocidos, con tamaño máximo.
 *
 * Cada pedido se guarda en D1 y se ve en tu propio panel, en /admin (protegido con ADMIN_KEY).
 * Opcional: si defines PINCEL_WEBHOOK y PINCEL_SECRET, también se reenvía, firmado con HMAC, al panel de Pincel IA,
 * y un cron lo reintenta cada 15 minutos si no respondió.
 */

const CAMPOS = ["nombre", "telefono", "correo", "ciudad", "direccion", "notas", "oferta", "pedido", "total", "metodo"];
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
  if (datos.metodo && !["contra_entrega", "anticipado"].includes(datos.metodo)) delete datos.metodo;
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

// ---------------------------------------------------------------- panel de pedidos (/admin)

const ESTADOS = ["nuevo", "confirmado", "enviado", "entregado", "cancelado"];
const igual = (a, b) => {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
};
const html = (cuerpo, status = 200, extra = {}) =>
  new Response(cuerpo, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex", "x-frame-options": "DENY", ...extra } });

const cookieEsperada = (env) => hmac(env.ADMIN_KEY, "pincel-admin-v1");
async function autenticado(request, env) {
  if (!env.ADMIN_KEY) return false;
  const c = (request.headers.get("cookie") || "").split(/;\s*/).find((x) => x.startsWith("adm="));
  return Boolean(c) && igual(c.slice(4), await cookieEsperada(env));
}

const ESTILO = `<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><style>
:root{color-scheme:light dark;--bg:#f6f5fa;--fg:#17151f;--mut:#615d70;--card:#fff;--line:#e2dfec;--acc:#6d28d9}
@media(prefers-color-scheme:dark){:root{--bg:#0f0d17;--fg:#f1eff8;--mut:#a29db4;--card:#181524;--line:#2a2638;--acc:#a78bfa}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,sans-serif;padding:20px 16px}
main{max-width:860px;margin:auto;display:grid;gap:14px}h1{margin:0;font-size:1.5rem}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;display:grid;gap:10px}
.fila{display:flex;gap:8px;flex-wrap:wrap;align-items:center;justify-content:space-between}
.mut{color:var(--mut);font-size:13px}.dato{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px 16px;margin:0}
dt{font-size:11px;color:var(--mut);text-transform:uppercase;letter-spacing:.04em}dd{margin:2px 0 0;overflow-wrap:anywhere;white-space:pre-line}
button,.b,select,input{font:inherit;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--fg);padding:8px 12px;cursor:pointer;text-decoration:none}
.p{background:var(--acc);color:#fff;border-color:transparent}input{width:100%;cursor:text}
.nuevo{border-color:var(--acc)}.err{color:#dc2626}
</style>`;

function paginaLogin(error = "") {
  return html(`<!doctype html><title>Pedidos</title>${ESTILO}<main style="max-width:380px;margin-top:12vh"><h1>Pedidos</h1>
<form class="card" method="post" action="/admin/entrar"><label>Clave de acceso<input type="password" name="clave" autofocus required autocomplete="current-password"></label>
${error ? `<span class="err">${error}</span>` : ""}<button class="p" type="submit">Entrar</button></form></main>`, error ? 401 : 200);
}

const PANEL = `<!doctype html><title>Pedidos</title>${ESTILO}<main>
<div class="fila"><h1>Pedidos y contactos</h1><div class="fila"><a class="b" href="/api/admin/pedidos.csv">Exportar CSV</a>
<form method="post" action="/admin/salir"><button type="submit">Salir</button></form></div></div>
<div id="lista" class="mut">Cargando…</div></main>
<script>
var ES=${JSON.stringify(ESTADOS)},ET={nombre:"Nombre",telefono:"Celular",correo:"Correo",ciudad:"Ciudad",direccion:"Dirección",oferta:"Oferta",pedido:"Pedido",total:"Total",metodo:"Pago",notas:"Comentarios"};
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e}
function api(m,u,b){return fetch(u,{method:m,headers:{"x-admin":"1","content-type":"application/json"},body:b?JSON.stringify(b):undefined}).then(function(r){if(r.status===401){location.reload();throw 0}return r.json()})}
function cargar(){api("GET","/api/admin/pedidos").then(function(d){
 var L=document.getElementById("lista");L.textContent="";
 if(!d.items.length){L.textContent="Aún no hay pedidos. Aparecerán aquí al instante.";return}
 d.items.forEach(function(p){
  var c=el("article","card"+(p.estado==="nuevo"?" nuevo":"")),f=el("div","fila"),t=el("div");
  t.appendChild(el("b",null,p.datos.nombre||p.datos.telefono||p.datos.correo||"Contacto"));t.appendChild(el("div","mut",new Date(p.creado).toLocaleString("es")+(p.pais?" · "+p.pais:"")));
  var a=el("div","fila"),s=el("select");ES.forEach(function(x){var o=el("option",null,x);o.value=x;if(x===p.estado)o.selected=true;s.appendChild(o)});
  s.onchange=function(){api("PATCH","/api/admin/pedidos/"+p.id,{estado:s.value}).then(cargar)};a.appendChild(s);
  if(p.datos.telefono){var w=el("a","b","WhatsApp");w.target="_blank";w.rel="noopener";w.href="https://wa.me/"+p.datos.telefono.replace(/\\D/g,"")+"?text="+encodeURIComponent("Hola"+(p.datos.nombre?" "+p.datos.nombre:"")+", te escribo por tu pedido.");a.appendChild(w)}
  var x=el("button",null,"Eliminar");x.onclick=function(){if(confirm("¿Eliminar este pedido?"))api("DELETE","/api/admin/pedidos/"+p.id).then(cargar)};a.appendChild(x);
  f.appendChild(t);f.appendChild(a);c.appendChild(f);
  var dl=el("dl","dato");Object.keys(ET).forEach(function(k){if(p.datos[k]&&k!=="nombre"){var g=el("div");g.appendChild(el("dt",null,ET[k]));g.appendChild(el("dd",null,p.datos[k]));dl.appendChild(g)}});
  c.appendChild(dl);L.appendChild(c)})})}
cargar();setInterval(cargar,20000);
</script>`;

async function adminEntrar(request, env) {
  const ip = request.headers.get("cf-connecting-ip") || "";
  const huella = (await sha256(`admin|${ip}`)).slice(0, 24);
  if (env.DB) {
    const desde = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { n } = (await env.DB.prepare("SELECT COUNT(*) AS n FROM intentos_admin WHERE ip_hash = ? AND creado >= ?").bind(huella, desde).first()) || { n: 0 };
    if (n >= 5) return paginaLogin("Demasiados intentos. Espera 15 minutos.");
  }
  const clave = String((await request.formData()).get("clave") || "");
  if (!igual(await sha256(clave), await sha256(env.ADMIN_KEY))) {
    if (env.DB) await env.DB.prepare("INSERT INTO intentos_admin (ip_hash, creado) VALUES (?,?)").bind(huella, new Date().toISOString()).run();
    return paginaLogin("Clave incorrecta.");
  }
  return new Response(null, {
    status: 303,
    headers: { location: "/admin", "set-cookie": `adm=${await cookieEsperada(env)}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=2592000` },
  });
}

const csvCelda = (v) => {
  let t = String(v ?? "");
  if (/^([=@]|[+\-](?!\d))/.test(t)) t = "'" + t; // evita que Excel lo tome como fórmula
  return `"${t.replace(/"/g, '""')}"`;
};

async function admin(request, env, pathname) {
  if (!env.ADMIN_KEY) return html("<!doctype html><meta charset=utf-8><p style='font-family:system-ui;padding:40px'>Falta configurar la clave del panel: <code>npx wrangler secret put ADMIN_KEY</code></p>", 503);
  if (pathname === "/admin/entrar" && request.method === "POST") return adminEntrar(request, env);
  if (pathname === "/admin/salir" && request.method === "POST") {
    return new Response(null, { status: 303, headers: { location: "/admin", "set-cookie": "adm=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0" } });
  }
  const dentro = await autenticado(request, env);
  if (pathname === "/admin") return dentro ? html(PANEL) : paginaLogin();
  if (!dentro) return json({ error: "Inicia sesión." }, 401);
  if (!env.DB) return json({ error: "Falta la base de datos D1." }, 500);

  if (pathname === "/api/admin/pedidos" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT id, creado, datos, pais, ciudad, estado FROM envios ORDER BY creado DESC LIMIT 500").all();
    return json({ items: (results || []).map((f) => ({ id: f.id, creado: f.creado, datos: JSON.parse(f.datos), pais: f.pais, ciudad: f.ciudad, estado: f.estado })) });
  }
  if (pathname === "/api/admin/pedidos.csv" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT creado, datos, pais, estado FROM envios ORDER BY creado DESC LIMIT 5000").all();
    const cols = [...CAMPOS, "utm_source", "utm_campaign"];
    const filas = [["fecha", ...cols, "pais", "estado"].map(csvCelda).join(",")];
    for (const f of results || []) {
      const d = JSON.parse(f.datos);
      filas.push([f.creado, ...cols.map((c) => d[c] || ""), f.pais, f.estado].map(csvCelda).join(","));
    }
    return new Response("﻿" + filas.join("\r\n"), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="pedidos.csv"', "cache-control": "no-store" } });
  }
  const m = pathname.match(/^\/api\/admin\/pedidos\/([A-Za-z0-9]{6,32})$/);
  if (m && (request.method === "PATCH" || request.method === "DELETE")) {
    if (request.headers.get("x-admin") !== "1") return json({ error: "Solicitud no válida." }, 400); // frena envíos desde otros sitios
    if (request.method === "DELETE") {
      await env.DB.prepare("DELETE FROM envios WHERE id = ?").bind(m[1]).run();
      return json({ ok: true });
    }
    const { estado } = await request.json().catch(() => ({}));
    if (!ESTADOS.includes(estado)) return json({ error: "Estado no válido." }, 400);
    await env.DB.prepare("UPDATE envios SET estado = ? WHERE id = ?").bind(estado, m[1]).run();
    return json({ ok: true });
  }
  return json({ error: "No encontrado." }, 404);
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (pathname === "/api/f") {
      if (request.method !== "POST") return json({ error: "Método no permitido." }, 405, { allow: "POST" });
      return recibir(request, env, ctx);
    }
    if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/api/admin/")) return admin(request, env, pathname);
    if (pathname.startsWith("/api/")) return json({ error: "No encontrado." }, 404);
    return env.ASSETS.fetch(request);
  },

  // Reintenta cada 15 minutos los contactos que el panel aún no recibió.
  async scheduled(_evento, env, ctx) {
    if (!env.DB || !env.PINCEL_WEBHOOK || !env.PINCEL_SECRET) return; // el reenvío es opcional
    const desde = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();
    const { results } = await env.DB.prepare("SELECT * FROM envios WHERE reenviado = 0 AND creado >= ? ORDER BY creado LIMIT 50").bind(desde).all();
    ctx.waitUntil(Promise.all((results || []).map((f) => reenviar(env, f))));
  },
};
