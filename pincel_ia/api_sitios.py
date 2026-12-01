"""API del constructor de sitios (panel) y rutas públicas: páginas alojadas en Pincel y recepción de formularios."""

from __future__ import annotations

import asyncio
import json
import re
import time

from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Route

from . import archivos, auth, config, db, sitio_publicar, sitios


def _error(e: Exception) -> JSONResponse:
    if isinstance(e, db.NoEncontrado):
        return JSONResponse({"error": str(e)}, status_code=404)
    if isinstance(e, (db.Invalido, ValueError)):
        return JSONResponse({"error": str(e)}, status_code=400)
    raise e


async def _json(request: Request, limite: int = 600_000) -> dict:
    try:
        cuerpo = await request.body()
        if len(cuerpo) > limite:
            raise db.Invalido("La solicitud es demasiado grande.")
        datos = json.loads(cuerpo)
    except db.Invalido:
        raise
    except Exception:
        raise db.Invalido("Solicitud inválida.")
    if not isinstance(datos, dict):
        raise db.Invalido("Solicitud inválida.")
    return datos


# ---------------------------------------------------------------- panel

@auth.requiere_sesion
async def lista(request: Request) -> Response:
    try:
        if request.method == "GET":
            return JSONResponse(await asyncio.to_thread(sitios.listar_sitios))
        d = await _json(request)
        s = await asyncio.to_thread(sitios.crear_sitio, str(d.get("nombre", "")), str(d.get("plantilla", "landing")))
        return JSONResponse(s, status_code=201)
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def plantillas(_: Request) -> Response:
    return JSONResponse(sitios.lista_plantillas())


@auth.requiere_sesion
async def vista(request: Request) -> Response:
    try:
        d = await _json(request)
        html = await asyncio.to_thread(sitios.html_vista, d.get("contenido"), str(d.get("nombre", "Sitio")))
        return JSONResponse({"html": html})
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def uno(request: Request) -> Response:
    sid = request.path_params["sid"]
    try:
        if request.method == "GET":
            return JSONResponse(await asyncio.to_thread(sitios.obtener_sitio, sid))
        if request.method == "DELETE":
            await asyncio.to_thread(sitios.eliminar_sitio, sid)
            return JSONResponse({"ok": True})
        return JSONResponse(await asyncio.to_thread(sitios.actualizar_sitio, sid, await _json(request)))
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def duplicar(request: Request) -> Response:
    try:
        return JSONResponse(await asyncio.to_thread(sitios.duplicar_sitio, request.path_params["sid"]), status_code=201)
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def medios(request: Request) -> Response:
    sid = request.path_params["sid"]
    try:
        if request.method == "GET":
            return JSONResponse(await asyncio.to_thread(sitios.listar_medios, sid))
        form = await request.form(max_files=1, max_part_size=config.MAX_BYTES)
        f = form.get("archivo")
        if f is None or not hasattr(f, "read"):
            raise db.Invalido("No llegó ningún archivo.")
        return JSONResponse(await asyncio.to_thread(sitios.guardar_medio, sid, await f.read()), status_code=201)
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def medio(request: Request) -> Response:
    try:
        await asyncio.to_thread(sitios.quitar_medio, request.path_params["sid"], request.path_params["mid"])
        return JSONResponse({"ok": True})
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def envios(request: Request) -> Response:
    sid = request.path_params["sid"]
    try:
        await asyncio.to_thread(sitios.obtener_sitio, sid)
        return JSONResponse(await asyncio.to_thread(sitios.listar_envios, sid))
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def envios_leer(request: Request) -> Response:
    await asyncio.to_thread(sitios.marcar_envios_leidos, request.path_params["sid"])
    return JSONResponse({"ok": True})


@auth.requiere_sesion
async def envio(request: Request) -> Response:
    await asyncio.to_thread(sitios.eliminar_envio, request.path_params["sid"], request.path_params["eid"])
    return JSONResponse({"ok": True})


@auth.requiere_sesion
async def envios_csv(request: Request) -> Response:
    sid = request.path_params["sid"]
    try:
        s = await asyncio.to_thread(sitios.obtener_sitio, sid)
        texto = await asyncio.to_thread(sitios.csv_envios, sid)
    except Exception as e:
        return _error(e)
    # BOM para que Excel respete las tildes
    return Response("﻿" + texto, media_type="text/csv; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{s["slug"]}-contactos.csv"'})


@auth.requiere_sesion
async def paquete(request: Request) -> Response:
    """Plan del paquete de Cloudflare: los textos ya listos y las imágenes por generar (una por petición)."""
    try:
        s = await asyncio.to_thread(sitios.obtener_sitio, request.path_params["sid"])
        return JSONResponse(await asyncio.to_thread(sitio_publicar.planear, s))
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def paquete_imagen(request: Request) -> Response:
    try:
        origen = request.query_params.get("o", "")
        ancho = int(request.query_params.get("w", "0"))
        if not sitios.nombre_de_archivo(f"/i/{origen}"):
            raise db.Invalido("Imagen inválida.")
        gen = await asyncio.to_thread(sitio_publicar.generar_imagen, origen, ancho)
        if gen is None:
            return Response(status_code=404)
        return Response(gen[0], media_type=gen[1])
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def cloudflare(request: Request) -> Response:
    sid = request.path_params["sid"]
    try:
        if request.method == "GET":
            return JSONResponse(await asyncio.to_thread(sitios.cf_estado, sid))
        return JSONResponse(await asyncio.to_thread(sitios.cf_guardar, sid, await _json(request)))
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def cloudflare_publicar(request: Request) -> Response:
    try:
        return JSONResponse(await asyncio.to_thread(sitios.cf_publicar, request.path_params["sid"]))
    except Exception as e:
        return _error(e)


# ---------------------------------------------------------------- público

def _ip(request: Request) -> str:
    adelante = request.headers.get("x-forwarded-for", "")
    return adelante.split(",")[0].strip() if adelante else (request.client.host if request.client else "")


async def pagina(request: Request) -> Response:
    slug = request.path_params["slug"]
    s = await asyncio.to_thread(sitios.obtener_por_slug, slug)
    if s is None or not s["publicado"]:
        return HTMLResponse(
            "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
            "<title>No disponible</title><body style='font-family:system-ui;text-align:center;padding:18vh 20px'>"
            "<h1>Esta página no está disponible</h1></body>", status_code=404)
    html = await asyncio.to_thread(sitios.html_publico, s)
    return HTMLResponse(html, headers={"Cache-Control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600"})


async def recibir(request: Request) -> Response:
    """Recibe un contacto: directo desde una página alojada en Pincel, o reenviado y firmado por el Worker de Cloudflare."""
    sid = request.path_params["sid"]
    try:
        cuerpo = await request.body()
        if len(cuerpo) > 20_000:
            return JSONResponse({"error": "Solicitud demasiado grande."}, status_code=413)
        sitio = await asyncio.to_thread(sitios.obtener_sitio, sid)
        firmado = request.headers.get("x-pincel-firma", "")
        try:
            crudo = json.loads(cuerpo)
        except ValueError:
            return JSONResponse({"error": "Solicitud inválida."}, status_code=400)
        if not isinstance(crudo, dict):
            return JSONResponse({"error": "Solicitud inválida."}, status_code=400)

        if firmado:  # viene del Worker: se comprueba la firma y que no sea un mensaje viejo repetido
            if not sitios.firma_valida(sitio["secreto"], cuerpo, firmado):
                return JSONResponse({"error": "Firma inválida."}, status_code=401)
            try:
                if abs(time.time() - float(crudo.get("ts", 0))) > 7 * 24 * 3600:
                    return JSONResponse({"error": "Mensaje vencido."}, status_code=400)
            except (TypeError, ValueError):
                return JSONResponse({"error": "Mensaje inválido."}, status_code=400)
            datos = crudo.get("datos") if isinstance(crudo.get("datos"), dict) else {}
            meta = crudo.get("meta") if isinstance(crudo.get("meta"), dict) else {}
            eid = re.sub(r"[^a-zA-Z0-9]", "", str(crudo.get("id", "")))[:32] or None
            r = await asyncio.to_thread(
                sitios.registrar_envio, sid, sitios.limpiar_envio(datos), "cloudflare", "",
                str(meta.get("pais", "")), str(meta.get("ciudad", "")), eid,
            )
            return JSONResponse({"ok": True, **r})

        # envío directo desde la página alojada en Pincel: trampa para robots, tiempo mínimo y límite por visitante
        if not sitio["publicado"]:
            return JSONResponse({"error": "Esta página no está publicada."}, status_code=404)
        if (isinstance(crudo.get("_web"), str) and crudo["_web"]) or float(crudo.get("_t") or 0) < 1:
            return JSONResponse({"ok": True})  # a un robot se le responde "ok" y no se guarda nada
        huella = sitios.hash_ip(sid, _ip(request))
        if await asyncio.to_thread(sitios.envios_recientes, sid, huella) >= 6:
            return JSONResponse({"error": "Demasiados intentos. Espera unos minutos."}, status_code=429)
        r = await asyncio.to_thread(sitios.registrar_envio, sid, sitios.limpiar_envio(crudo), "pincel", huella)
        return JSONResponse({"ok": True, "id": r["id"]})
    except Exception as e:
        return _error(e)


rutas = [
    Route("/api/sitios", lista, methods=["GET", "POST"]),
    Route("/api/sitios/plantillas", plantillas, methods=["GET"]),
    Route("/api/sitios/vista", vista, methods=["POST"]),
    Route("/api/sitios/{sid}", uno, methods=["GET", "PATCH", "DELETE"]),
    Route("/api/sitios/{sid}/duplicar", duplicar, methods=["POST"]),
    Route("/api/sitios/{sid}/medios", medios, methods=["GET", "POST"]),
    Route("/api/sitios/{sid}/medios/{mid}", medio, methods=["DELETE"]),
    Route("/api/sitios/{sid}/envios", envios, methods=["GET"]),
    Route("/api/sitios/{sid}/envios/leer", envios_leer, methods=["POST"]),
    Route("/api/sitios/{sid}/envios/{eid}", envio, methods=["DELETE"]),
    Route("/api/sitios/{sid}/envios.csv", envios_csv, methods=["GET"]),
    Route("/api/sitios/{sid}/paquete", paquete, methods=["GET"]),
    Route("/api/sitios/{sid}/paquete/imagen", paquete_imagen, methods=["GET"]),
    Route("/api/sitios/{sid}/cloudflare", cloudflare, methods=["GET", "PUT"]),
    Route("/api/sitios/{sid}/cloudflare/publicar", cloudflare_publicar, methods=["POST"]),
    Route("/api/f/{sid}", recibir, methods=["POST"]),
    Route("/s/{slug}", pagina, methods=["GET"]),
]
