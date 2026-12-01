"""Publicación automática de un sitio en Cloudflare (Workers + archivos estáticos + D1), sin descargar el ZIP.

Sigue el mismo protocolo que usa `wrangler deploy`:
  1. D1: se busca o se crea la base `<slug>-envios` y se aplica el esquema.
  2. Archivos estáticos: se calcula un manifiesto (hash BLAKE3 de «base64 + extensión», 32 caracteres), se abre una
     sesión de subida y se suben solo los archivos que Cloudflare todavía no tiene.
  3. Worker: se sube el script con sus conexiones (assets, D1, variables y secretos) y la configuración de archivos.
  4. Se activa la dirección workers.dev.

Las credenciales (CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID) viven solo en las variables del servidor.
"""

from __future__ import annotations

import base64
import json
import mimetypes
import re
import time

import httpx
from blake3 import blake3

from . import archivos, config, sitio_publicar

BASE = "https://api.cloudflare.com/client/v4"
RUN_WORKER_FIRST = ["/api/*", "/admin", "/admin/*"]
FECHA_COMPATIBILIDAD = "2025-09-01"


class CFError(Exception):
    """Error de Cloudflare ya explicado en español."""


PISTAS = {
    10000: "El token no tiene permisos suficientes. Crea uno con «Workers Scripts: Edit» y «D1: Edit» para tu cuenta.",
    10001: "Cloudflare no reconoce el token. Revisa CLOUDFLARE_API_TOKEN.",
    10007: "Cloudflare no encontró el recurso. Revisa CLOUDFLARE_ACCOUNT_ID.",
    7003: "El ID de cuenta no es válido. Revisa CLOUDFLARE_ACCOUNT_ID.",
}


def configurado() -> bool:
    return bool(config.CF_TOKEN and config.CF_CUENTA)


def hash_archivo(datos: bytes, nombre: str) -> str:
    """Mismo cálculo que Wrangler: BLAKE3 de (contenido en base64 + extensión sin punto), primeros 32 caracteres."""
    extension = nombre.rsplit(".", 1)[-1] if "." in nombre.rsplit("/", 1)[-1] else ""
    return blake3((base64.b64encode(datos).decode() + extension).encode()).hexdigest()[:32]


class Cliente:
    def __init__(self, token: str, cuenta: str, http: httpx.Client | None = None):
        self.cuenta = cuenta
        self.http = http or httpx.Client(timeout=45)
        self.token = token

    def _resultado(self, r: httpx.Response):
        try:
            cuerpo = r.json()
        except ValueError:
            raise CFError(f"Cloudflare respondió algo inesperado (HTTP {r.status_code}).")
        if r.status_code >= 400 or not cuerpo.get("success", True):
            errores = cuerpo.get("errors") or []
            codigo = errores[0].get("code") if errores else None
            texto = errores[0].get("message") if errores else f"HTTP {r.status_code}"
            raise CFError(PISTAS.get(codigo) or f"Cloudflare: {texto}" + (f" (código {codigo})" if codigo else ""))
        return cuerpo.get("result")

    def pedir(self, metodo: str, ruta: str, reintentos: int = 3, auth: str | None = None, headers: dict | None = None, **kw):
        cabeceras = {"Authorization": f"Bearer {auth or self.token}", **(headers or {})}
        ultimo: Exception | None = None
        for intento in range(reintentos):
            try:
                r = self.http.request(metodo, BASE + ruta, headers=cabeceras, **kw)
            except httpx.HTTPError as e:
                ultimo = CFError(f"No se pudo conectar con Cloudflare: {e.__class__.__name__}")
                time.sleep(1.5 * (intento + 1))
                continue
            if r.status_code in (429, 500, 502, 503, 504) and intento < reintentos - 1:
                time.sleep(1.5 * (intento + 1))
                continue
            return self._resultado(r)
        raise ultimo or CFError("No se pudo conectar con Cloudflare.")

    # ---------------------------------------------------------------- D1
    def d1(self, nombre: str, esquema: str) -> str:
        base = f"/accounts/{self.cuenta}/d1/database"
        existentes = self.pedir("GET", base, params={"name": nombre}) or []
        previa = next((d for d in existentes if d.get("name") == nombre), None)
        uuid = previa["uuid"] if previa else self.pedir("POST", base, json={"name": nombre})["uuid"]
        for sentencia in (s.strip() for s in re.sub(r"--[^\n]*", "", esquema).split(";")):
            if sentencia:
                self.pedir("POST", f"{base}/{uuid}/query", json={"sql": sentencia + ";"})
        return uuid

    # ---------------------------------------------------------------- archivos estáticos
    def subir_archivos(self, nombre_worker: str, archivos_: dict[str, bytes]) -> str:
        """Devuelve el token de finalización para adjuntar los archivos al Worker."""
        manifiesto = {ruta: {"hash": hash_archivo(datos, ruta), "size": len(datos)} for ruta, datos in archivos_.items()}
        sesion = self.pedir("POST", f"/accounts/{self.cuenta}/workers/scripts/{nombre_worker}/assets-upload-session", json={"manifest": manifiesto})
        if not sesion or not sesion.get("jwt"):
            raise CFError("Cloudflare no abrió la sesión de subida de archivos. Inténtalo de nuevo.")
        por_hash = {m["hash"]: ruta for ruta, m in manifiesto.items()}
        jwt = sesion["jwt"]
        for cubeta in sesion.get("buckets") or []:
            partes = []
            for h in cubeta:
                ruta = por_hash.get(h)
                if ruta is None:
                    raise CFError("Cloudflare pidió un archivo que no existe en el sitio.")
                tipo = mimetypes.guess_type(ruta)[0] or "application/null"
                partes.append((h, (h, base64.b64encode(archivos_[ruta]), tipo)))
            res = self.pedir("POST", f"/accounts/{self.cuenta}/workers/assets/upload", params={"base64": "true"}, auth=sesion["jwt"], files=partes)
            if res and res.get("jwt"):
                jwt = res["jwt"]  # al terminar la última cubeta, Cloudflare entrega el token definitivo
        return jwt

    # ---------------------------------------------------------------- Worker
    def subir_worker(self, nombre: str, codigo: str, jwt: str, d1_id: str, variables: dict[str, str], secretos: dict[str, str], encabezados: str) -> None:
        conexiones = [{"name": "ASSETS", "type": "assets"}, {"name": "DB", "type": "d1", "id": d1_id}]
        conexiones += [{"name": k, "type": "plain_text", "text": v} for k, v in variables.items()]
        conexiones += [{"name": k, "type": "secret_text", "text": v} for k, v in secretos.items()]
        metadatos = {
            "main_module": "worker.js",
            "compatibility_date": FECHA_COMPATIBILIDAD,
            "bindings": conexiones,
            "keep_bindings": ["secret_text"],  # los secretos que no enviamos ahora se conservan
            "assets": {"jwt": jwt, "config": {"run_worker_first": RUN_WORKER_FIRST, "_headers": encabezados}},
        }
        self.pedir("PUT", f"/accounts/{self.cuenta}/workers/scripts/{nombre}", files=[
            ("metadata", (None, json.dumps(metadatos), "application/json")),
            ("worker.js", ("worker.js", codigo.encode(), "application/javascript+module")),
        ])

    def activar_url(self, nombre: str) -> str:
        self.pedir("POST", f"/accounts/{self.cuenta}/workers/scripts/{nombre}/subdomain",
                   json={"enabled": True, "previews_enabled": False}, headers={"Cloudflare-Workers-Script-Api-Date": "2025-08-01"})
        sub = (self.pedir("GET", f"/accounts/{self.cuenta}/workers/subdomain") or {}).get("subdomain")
        if not sub:
            raise CFError("Tu cuenta aún no tiene una dirección workers.dev. Actívala en Cloudflare → Workers & Pages y vuelve a publicar.")
        return f"https://{nombre}.{sub}.workers.dev"


def publicar(sitio: dict, secretos: dict[str, str], http: httpx.Client | None = None) -> dict:
    """Publica el sitio. `secretos` puede traer ADMIN_KEY, TURNSTILE_SECRET, PINCEL_SECRET (los ausentes se conservan)."""
    if not configurado():
        raise CFError("Falta conectar tu cuenta de Cloudflare: agrega CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID en las variables del servidor.")
    nombre = re.sub(r"[^a-z0-9-]", "", sitio["slug"].lower()).strip("-")[:54] or "sitio"
    plan = sitio_publicar.planear(sitio)
    pref = f"{plan['slug']}/public/"
    estaticos: dict[str, bytes] = {}
    for ruta, texto in plan["textos"].items():
        if ruta.startswith(pref) and not ruta.endswith("/_headers"):
            estaticos["/" + ruta[len(pref):]] = texto.encode()
    for im in plan["imagenes"]:
        gen = archivos.leer_original(im["origen"]) and sitio_publicar.generar_imagen(im["origen"], im["ancho"])
        if gen:
            estaticos["/" + im["ruta"][len(pref):]] = gen[0]
    encabezados = plan["textos"][pref + "_headers"]
    codigo = plan["textos"][f"{plan['slug']}/src/worker.js"]
    esquema = plan["textos"][f"{plan['slug']}/schema.sql"]

    cf = Cliente(config.CF_TOKEN, config.CF_CUENTA, http)
    d1_id = cf.d1(f"{nombre}-envios", esquema)
    jwt = cf.subir_archivos(nombre, estaticos)
    variables = {"SITIO_ID": sitio["id"]}
    cf.subir_worker(nombre, codigo, jwt, d1_id, variables, {k: v for k, v in secretos.items() if v}, encabezados)
    url = cf.activar_url(nombre)
    return {"url": url, "admin": url + "/admin", "d1_id": d1_id, "worker": nombre, "archivos": len(estaticos), "avisos": plan["avisos"]}
