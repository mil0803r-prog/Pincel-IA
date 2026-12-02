"""API del panel de utilidad."""

from __future__ import annotations

import asyncio

from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

from . import auth, db, operacion, utilidad


def _error(e: Exception) -> JSONResponse:
    if isinstance(e, db.NoEncontrado):
        return JSONResponse({"error": str(e)}, status_code=404)
    if isinstance(e, (db.Invalido, ValueError)):
        return JSONResponse({"error": str(e)}, status_code=400)
    raise e


@auth.requiere_sesion
async def resumen(request: Request) -> Response:
    try:
        return JSONResponse(await asyncio.to_thread(utilidad.resumen, request.query_params.get("periodo", "mes_anterior")))
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def configuracion(request: Request) -> Response:
    try:
        datos = await request.json()
        if not isinstance(datos, dict):
            raise db.Invalido("Solicitud inválida.")
        return JSONResponse({"costo_devolucion": await asyncio.to_thread(utilidad.guardar_costo_devolucion, datos.get("costo_devolucion"))})
    except Exception as e:
        return _error(e)


@auth.requiere_sesion
async def admin_pedidos(_: Request) -> Response:
    try:
        return JSONResponse(await asyncio.to_thread(operacion.resumen))
    except Exception as e:
        return _error(e)


rutas = [
    Route("/api/operacion", admin_pedidos, methods=["GET"]),
    Route("/api/utilidad", resumen, methods=["GET"]),
    Route("/api/utilidad/config", configuracion, methods=["PUT"]),
]
