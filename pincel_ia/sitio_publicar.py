"""Paquete para publicar un sitio en Cloudflare (Workers + archivos estáticos + D1 + Turnstile).

El ZIP contiene un proyecto listo para `npx wrangler deploy`:
  public/            la página (HTML con el CSS dentro) y las imágenes ya optimizadas en WebP
  src/worker.js      recibe el formulario en /api/f, valida, guarda en D1 y avisa al panel
  schema.sql         tabla de envíos
  wrangler.toml      configuración
  LEEME.md           pasos en español
"""

from __future__ import annotations

import hashlib
import io
import re
import zipfile
from pathlib import Path

from PIL import Image, ImageOps

from . import archivos, config, sitios
from .sitio_render import e, imagen_ok, render

RECURSOS = Path(__file__).resolve().parent / "cloudflare"
ANCHOS = (480, 960, 1600)


def _urls_de_imagenes(contenido: dict) -> list[str]:
    """Todas las direcciones de imagen del sitio, en orden de aparición y sin repetir."""
    vistas: list[str] = []

    def recorrer(v, clave: str = ""):
        if isinstance(v, dict):
            for k, x in v.items():
                recorrer(x, k)
        elif isinstance(v, list):
            for x in v:
                recorrer(x, clave)
        elif isinstance(v, str) and clave in sitios.IMAGENES_CLAVES and imagen_ok(v) and v not in vistas:
            vistas.append(v)

    recorrer(contenido.get("bloques", []))
    og = (contenido.get("ajustes") or {}).get("og_imagen", "")
    if isinstance(og, str) and imagen_ok(og) and og not in vistas:
        vistas.append(og)
    return vistas


def _base(nombre: str) -> str:
    return hashlib.sha256(nombre.encode()).hexdigest()[:10]


def _dimensiones(nombre: str, datos: bytes | None) -> tuple[int, int] | None:
    dims = sitios.dimensiones(nombre)
    if dims:
        return dims
    if datos is None:
        return None
    try:
        with Image.open(io.BytesIO(datos)) as im:
            return ImageOps.exif_transpose(im).size
    except Exception:
        return None


def _plan_imagen(nombre: str, ancho0: int, alto0: int) -> tuple[dict, list[dict]]:
    """Qué archivos se generan para una imagen y cómo la usa la página (sin crear nada todavía)."""
    base = _base(nombre)
    if nombre.lower().endswith(".gif"):  # un GIF animado no se convierte: se copia tal cual
        ruta = f"img/{base}.gif"
        return {"src": "/" + ruta, "w": ancho0, "h": alto0}, [{"ruta": ruta, "origen": nombre, "ancho": 0}]
    anchos = sorted({min(w, ancho0) for w in ANCHOS})
    destinos = [{"ruta": f"img/{base}-{w}.webp", "origen": nombre, "ancho": w} for w in anchos]
    mayor = destinos[-1]
    # por defecto se usa la versión de 960 px (o la mayor si la imagen original es más chica)
    usada = next((d for d in destinos if d["ancho"] >= 960), mayor)
    info = {"src": "/" + usada["ruta"], "w": mayor["ancho"], "h": max(1, round(alto0 * mayor["ancho"] / ancho0))}
    if len(destinos) > 1:
        info["srcset"] = ", ".join(f"/{d['ruta']} {d['ancho']}w" for d in destinos)
    return info, destinos


def generar_imagen(nombre: str, ancho: int) -> tuple[bytes, str] | None:
    """Crea una de las versiones de una imagen (WebP al ancho pedido) o devuelve la original si es un GIF."""
    leido = archivos.leer_original(nombre)
    if not leido:
        return None
    if ancho <= 0:
        return leido[0], leido[1]
    with Image.open(io.BytesIO(leido[0])) as im:
        im = ImageOps.exif_transpose(im)
        im = im.convert("RGBA" if im.mode in ("RGBA", "LA", "P") else "RGB")
    ancho = max(16, min(int(ancho), im.width))
    if ancho != im.width:
        im = im.resize((ancho, max(1, round(im.height * ancho / im.width))), Image.LANCZOS)
    buf = io.BytesIO()
    im.save(buf, "WEBP", quality=80, method=5)
    return buf.getvalue(), "image/webp"


def planear(sitio: dict) -> dict:
    """Todo lo que lleva el paquete: textos listos y la lista de imágenes por generar."""
    contenido = sitio["contenido"]
    ajustes = contenido.get("ajustes") or {}
    mapa: dict[str, dict] = {}
    imagenes: list[dict] = []
    avisos: list[str] = []
    for url in _urls_de_imagenes(contenido):
        nombre = sitios.nombre_de_archivo(url)
        if not nombre:  # imagen de otro sitio: se deja enlazada tal cual
            mapa[url] = {"src": url}
            continue
        dims = _dimensiones(nombre, None)
        if dims is None:
            leido = archivos.leer_original(nombre)
            dims = _dimensiones(nombre, leido[0] if leido else None)
        if dims is None:
            avisos.append(f"No se encontró la imagen {nombre}; el sitio queda sin ella.")
            mapa[url] = {"src": ""}
            continue
        info, destinos = _plan_imagen(nombre, *dims)
        mapa[url] = info
        imagenes += [d for d in destinos if d not in imagenes]

    def resolver(url: str) -> dict:
        return mapa.get(url) or {"src": url}

    dominio = str(ajustes.get("dominio") or "").strip().rstrip("/")
    html = render(
        contenido, sitio["nombre"], modo="cloudflare", accion="/api/f", resolver=resolver,
        base=dominio if dominio.startswith("https://") else "", sitio_id=sitio["id"],
    )

    slug = sitio["slug"]
    wrangler = f'''name = "{slug}"
main = "src/worker.js"
compatibility_date = "2025-09-01"

# Cloudflare sirve la carpeta public/ desde su red; el Worker solo se ejecuta en /api/* y /admin (tu panel de pedidos)
[assets]
directory = "./public"
binding = "ASSETS"
run_worker_first = ["/api/*", "/admin", "/admin/*"]

[[d1_databases]]
binding = "DB"
database_name = "{slug}-envios"
database_id = "PEGA-AQUI-EL-ID-DE-TU-BASE-D1"

[vars]
SITIO_ID = "{sitio["id"]}"

# Opcional: reenviar también cada pedido al panel de Pincel IA (además de guardarlo aquí).
# Quita el # de la línea siguiente y guarda el secreto con: npx wrangler secret put PINCEL_SECRET
# PINCEL_WEBHOOK = "{sitio["webhook"]}"

# Reintenta cada 15 minutos los pedidos que el panel de Pincel aún no recibió (solo si activas el reenvío)
[triggers]
crons = ["*/15 * * * *"]
'''
    encabezados = """/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: SAMEORIGIN
  Permissions-Policy: camera=(), microphone=(), geolocation=()

/
  Cache-Control: public, max-age=0, must-revalidate

/img/*
  Cache-Control: public, max-age=31536000, immutable
"""
    paquete_json = f'''{{
  "name": "{slug}",
  "private": true,
  "scripts": {{
    "deploy": "wrangler deploy",
    "dev": "wrangler dev"
  }},
  "devDependencies": {{
    "wrangler": "^4"
  }}
}}
'''
    textos = {
        f"{slug}/public/index.html": html,
        f"{slug}/public/_headers": encabezados,
        f"{slug}/public/robots.txt": "User-agent: *\nAllow: /\n" if ajustes.get("indexar", True) else "User-agent: *\nDisallow: /\n",
        f"{slug}/src/worker.js": (RECURSOS / "worker.js").read_text(encoding="utf-8"),
        f"{slug}/schema.sql": (RECURSOS / "schema.sql").read_text(encoding="utf-8"),
        f"{slug}/wrangler.toml": wrangler,
        f"{slug}/package.json": paquete_json,
        f"{slug}/.gitignore": "node_modules\n.wrangler\n.dev.vars\n",
        f"{slug}/LEEME.md": _leeme(sitio),
    }
    for im in imagenes:
        im["ruta"] = f"{slug}/public/{im['ruta']}"
    return {"slug": slug, "textos": textos, "imagenes": imagenes, "avisos": avisos, "bytes_html": len(html.encode())}


def construir_zip(sitio: dict) -> tuple[bytes, dict]:
    """El ZIP completo en el servidor (para servidores con disco; en Vercel lo arma el navegador)."""
    plan = planear(sitio)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as z:
        for ruta, texto in plan["textos"].items():
            z.writestr(ruta, texto)
        for im in plan["imagenes"]:
            gen = generar_imagen(im["origen"], im["ancho"])
            if gen:
                z.writestr(im["ruta"], gen[0])
    return buf.getvalue(), {"imagenes": len(plan["imagenes"]), "avisos": plan["avisos"]}


def _leeme(sitio: dict) -> str:
    slug = sitio["slug"]
    return f"""# {sitio["nombre"]} — publicar en Cloudflare

Todo vive en Cloudflare: la landing (archivos estáticos desde su red), el formulario (Worker con Turnstile),
los pedidos (base D1) y tu panel de pedidos en `/admin`. No necesitas ningún otro servidor para vender.

## Una sola vez
1. Cuenta gratuita en https://dash.cloudflare.com y Node.js 20 o superior.
2. En esta carpeta:
   ```bash
   npm install
   npx wrangler login
   ```

## Base de datos de pedidos
```bash
npx wrangler d1 create {slug}-envios
```
Copia el `database_id` que muestra y pégalo en `wrangler.toml` (reemplaza `PEGA-AQUI-EL-ID-DE-TU-BASE-D1`). Luego:
```bash
npx wrangler d1 execute {slug}-envios --remote --file=schema.sql
```

## Clave de tu panel de pedidos
Elige una clave larga (la usarás para entrar a `/admin`) y guárdala:
```bash
npx wrangler secret put ADMIN_KEY
```

## Proteger el formulario con Turnstile (recomendado, gratis)
1. En Cloudflare: **Turnstile → Add widget**; agrega tu dominio y copia la *Site key* y la *Secret key*.
2. En Pincel IA (Ajustes del sitio → Protección) pega la *Site key* y vuelve a descargar este paquete.
3. Guarda la clave secreta:
   ```bash
   npx wrangler secret put TURNSTILE_SECRET
   ```

## Publicar
```bash
npx wrangler deploy
```
Te dará una dirección `https://{slug}.TU-USUARIO.workers.dev`. Tus pedidos están en `https://{slug}.TU-USUARIO.workers.dev/admin`.
Para usar tu dominio: **Workers & Pages → {slug} → Settings → Domains & Routes → Add → Custom domain**.

## Actualizar la landing
Edita en Pincel IA, descarga el paquete nuevo, copia **solo la carpeta `public/`** sobre la anterior y ejecuta
`npx wrangler deploy`. Tu `wrangler.toml`, la base de datos y los secretos no cambian.

## Qué incluye la seguridad
- Turnstile y una trampa invisible para robots.
- Máximo 6 envíos por visitante cada 10 minutos (se guarda una huella, nunca la IP).
- Solo se aceptan los campos del formulario, con tamaño máximo.
- El panel `/admin` pide clave, bloquea tras 5 intentos fallidos y usa una cookie segura.

## Opcional: ver también los pedidos en Pincel IA
En `wrangler.toml` quita el `#` de la línea `PINCEL_WEBHOOK` y guarda el secreto del sitio
(pestaña Publicar de Pincel IA):
```bash
npx wrangler secret put PINCEL_SECRET
```
Cada pedido se firma (HMAC) al enviarse, y se reintenta cada 15 minutos si Pincel IA no respondió.

## Ver los pedidos desde la terminal
```bash
npx wrangler d1 execute {slug}-envios --remote --command "SELECT creado, datos, estado FROM envios ORDER BY creado DESC LIMIT 20"
```
"""
