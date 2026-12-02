"""Administración de pedidos (estilo Aliclick): alertas, semáforo de transportadoras, estados, tendencia y tabla de pedidos.

Igual que el panel de utilidad, trabaja sobre pedidos NORMALIZADOS que entrega una fuente intercambiable (`FUENTES`).
Pedido normalizado:
    id, fecha (YYYY-MM-DD), estado (texto de la transportadora: ENTREGADO, RECHAZADO, DEVOLUCION, EN PROCESAMIENTO, NOVEDAD,
    RECLAMA EN OFICINA, CANCELADO...), dias (días desde el último movimiento), cliente, ciudad, departamento, direccion,
    transportadora, guia, proveedor, producto, unidades, venta (recaudo contra entrega), costo, flete, flete_devolucion
"""

from __future__ import annotations

import os
import random
from collections import Counter, defaultdict
from datetime import timedelta

from .db import Invalido
from .utilidad import hoy

# Cada estado de la transportadora cae en un grupo: sirve para el semáforo, los colores y las alertas.
GRUPOS = {
    "ENTREGADO": "entregado", "RECHAZADO": "devolucion", "DEVOLUCION": "devolucion", "CANCELADO": "devolucion",
    "EN PROCESAMIENTO": "proceso", "EN RUTA": "proceso", "RECOLECTADO": "proceso", "RECLAMA EN OFICINA": "proceso", "NOVEDAD": "novedad",
}
PLAZO_OFICINA = 5  # días en oficina antes de considerarse «pasado del plazo»
DEPARTAMENTOS = ["SANTANDER", "CAUCA", "BOYACA", "ANTIOQUIA", "BOLIVAR", "CORDOBA", "NARIÑO", "CUNDINAMARCA", "HUILA", "VALLE", "ATLANTICO"]
NOMBRES = ["Rosaura Torres", "Ana Lucía Flórez", "Adiel Felipe Castañeda", "Marta Ruiz", "Luis Mora", "Carolina Peña", "Jorge Ríos", "Diana Gómez", "Camilo Vega", "Sandra Ortiz"]
PRODUCTOS = ["Pulsera + Collar Amor Candado + Caja Regalo", "Crema Facial Glow", "Reloj Minimal Dorado", "Set Brochas Pro"]


def _demo() -> list[dict]:
    azar = random.Random(hoy().toordinal())
    pedidos = []
    for n in range(34):
        venta = azar.choice([59900, 89900, 91900, 119900, 149900])
        estado = azar.choices(
            ["ENTREGADO", "RECHAZADO", "DEVOLUCION", "EN PROCESAMIENTO", "NOVEDAD", "RECLAMA EN OFICINA", "EN RUTA"], weights=[40, 8, 8, 12, 8, 6, 18])[0]
        transp = azar.choices(["INTERRAPIDISIMO", "ENVIA", "COORDINADORA"], weights=[70, 20, 10])[0]
        pedidos.append({
            "id": str(98000000 + azar.randint(1000, 999999)), "fecha": (hoy() - timedelta(days=azar.randint(0, 60))).isoformat(),
            "estado": estado, "dias": azar.randint(1, 9) if estado in ("NOVEDAD", "RECLAMA EN OFICINA", "EN RUTA") else azar.randint(0, 3),
            "cliente": azar.choice(NOMBRES), "ciudad": azar.choice(["SAN LUIS DE GACENO", "EL COCUY", "SOCORRO", "BOGOTA", "CALI", "MEDELLIN"]),
            "departamento": azar.choice(DEPARTAMENTOS), "direccion": f"CALLE {azar.randint(1, 80)} # {azar.randint(1, 60)}-{azar.randint(1, 99)}",
            "transportadora": transp, "guia": str(azar.randint(240000000000, 249999999999)), "proveedor": "BODEGA 1",
            "producto": azar.choice(PRODUCTOS), "unidades": azar.choice([1, 1, 1, 2]), "venta": venta, "costo": round(venta * azar.uniform(0.35, 0.45), -2),
            "flete": azar.choice([12000, 15000, 18000]), "flete_devolucion": azar.choice([13800, 18000]),
        })
    return pedidos


def _aliclick() -> list[dict]:
    """Conector de Aliclick. PENDIENTE: falta la documentación de su API (dirección, autenticación y campos)."""
    if not (os.environ.get("ALICLICK_API_URL") and os.environ.get("ALICLICK_API_KEY")):
        raise Invalido("Falta conectar Aliclick: define ALICLICK_API_URL y ALICLICK_API_KEY en las variables del servidor.")
    raise Invalido("El conector de Aliclick aún no está terminado: falta la documentación de su API para mapear los pedidos.")


FUENTES = {"demo": ("Datos de ejemplo", _demo), "aliclick": ("Aliclick", _aliclick)}


def fuente_activa() -> str:
    f = os.environ.get("PINCEL_FUENTE_PEDIDOS", "demo").strip().lower()
    return f if f in FUENTES else "demo"


def grupo(p: dict) -> str:
    return GRUPOS.get(p["estado"].upper(), "proceso")


def _util(p: dict) -> int:
    return p["venta"] - p["costo"] - p["flete"]


def _pct(a: int, b: int) -> int | None:
    return round(100 * a / b) if b else None


def semaforo(efectividad: int | None) -> str:
    if efectividad is None:
        return "Sin datos"
    return "Óptimo" if efectividad >= 85 else "Aceptable" if efectividad >= 70 else "Crítico"


def calcular(pedidos: list[dict]) -> dict:
    g = {p["id"]: grupo(p) for p in pedidos}
    ent = [p for p in pedidos if g[p["id"]] == "entregado"]
    dev = [p for p in pedidos if g[p["id"]] == "devolucion"]
    nov = [p for p in pedidos if g[p["id"]] == "novedad"]
    proc = [p for p in pedidos if g[p["id"]] == "proceso"]
    oficina = [p for p in pedidos if p["estado"].upper() == "RECLAMA EN OFICINA"]
    oficina_tarde = [p for p in oficina if p["dias"] >= PLAZO_OFICINA]
    sin_despachar = [p for p in pedidos if p["estado"].upper() == "EN PROCESAMIENTO"]
    n = len(pedidos)
    recaudo = sum(p["venta"] for p in pedidos)
    utilidad = sum(_util(p) for p in ent)
    cobrar = [p for p in pedidos if g[p["id"]] in ("proceso", "novedad")]
    tiempos = [p["dias"] for p in ent]

    kpis = {
        "pedidos": n, "recaudo_total": recaudo, "ticket_promedio": round(recaudo / n) if n else 0,
        "utilidad_entregada": utilidad, "margen": _pct(utilidad, sum(p["venta"] for p in ent)),
        "utilidad_promedio": round(utilidad / len(ent)) if ent else 0,
        "entregados": len(ent), "pct_entregados": _pct(len(ent), n), "recaudado_entregados": sum(p["venta"] for p in ent),
        "devoluciones": len(dev), "pct_devoluciones": _pct(len(dev), n),
        "en_proceso": len(proc) - len(oficina), "novedades": len(nov),
        "por_cobrar": sum(p["venta"] for p in cobrar), "en_transito": len(cobrar),
        "entrega_promedio": round(sum(tiempos) / len(tiempos)) if tiempos else None, "entrega_maxima": max(tiempos) if tiempos else None,
        "perdida_devoluciones": sum(p["flete_devolucion"] for p in dev),
    }
    alertas = {"novedades": len(nov), "oficina_tarde": len(oficina_tarde), "oficina": len(oficina), "sin_despachar": len(sin_despachar)}
    atencion = sorted(nov + oficina, key=lambda p: -p["dias"])

    transp: dict[str, dict] = defaultdict(lambda: Counter())
    for p in pedidos:
        t = transp[p["transportadora"]]
        t["pedidos"] += 1
        t[g[p["id"]]] += 1
        t["recaudo"] += p["venta"]
        if g[p["id"]] == "entregado":
            t["utilidad"] += _util(p)
    transportadoras = []
    for nombre, t in sorted(transp.items(), key=lambda x: -x[1]["pedidos"]):
        finalizados = t["entregado"] + t["devolucion"]
        ef = _pct(t["entregado"], finalizados)
        transportadoras.append({
            "nombre": nombre, "pedidos": t["pedidos"], "entregados": t["entregado"], "devueltos": t["devolucion"], "en_proceso": t["proceso"],
            "novedades": t["novedad"], "recaudo": t["recaudo"], "utilidad": t["utilidad"], "efectividad": ef, "semaforo": semaforo(ef),
        })

    conteo = Counter(p["estado"].upper() for p in pedidos)
    por_estado = [{"estado": e, "grupo": GRUPOS.get(e, "proceso"), "cantidad": c, "pct": round(100 * c / n, 1)} for e, c in conteo.most_common()] if n else []

    dias: dict[str, dict] = defaultdict(lambda: {"pedidos": 0, "recaudo": 0})
    for p in pedidos:
        dias[p["fecha"]]["pedidos"] += 1
        dias[p["fecha"]]["recaudo"] += p["venta"]
    tendencia = [{"fecha": f, **v} for f, v in sorted(dias.items())][-30:]

    dep = Counter(p["departamento"] for p in pedidos)
    por_departamento = [{"departamento": d, "pedidos": c} for d, c in dep.most_common(10)]
    prod: dict[str, dict] = defaultdict(lambda: {"unidades": 0, "pedidos": 0})
    for p in pedidos:
        prod[p["producto"]]["unidades"] += p["unidades"]
        prod[p["producto"]]["pedidos"] += 1
    productos = [{"producto": k, **v} for k, v in sorted(prod.items(), key=lambda x: -x[1]["unidades"])][:8]

    prov: dict[str, dict] = defaultdict(lambda: {"pedidos": 0, "retrasos": 0})
    for p in pedidos:
        prov[p["proveedor"]]["pedidos"] += 1
        if p["estado"].upper() == "EN PROCESAMIENTO" and p["dias"] >= 3:
            prov[p["proveedor"]]["retrasos"] += 1
    proveedores = [{"proveedor": k, **v} for k, v in prov.items()]

    for p in pedidos:
        p["grupo"] = g[p["id"]]
        p["utilidad"] = _util(p)
    return {
        "kpis": kpis, "alertas": alertas, "atencion": atencion, "transportadoras": transportadoras, "por_estado": por_estado,
        "tendencia": tendencia, "por_departamento": por_departamento, "productos": productos, "proveedores": proveedores,
        "pedidos": sorted(pedidos, key=lambda p: p["fecha"], reverse=True)[:300],
    }


def resumen() -> dict:
    from datetime import datetime

    from .utilidad import ZONA

    nombre, funcion = FUENTES[fuente_activa()]
    return {
        **calcular(funcion()), "fuente": fuente_activa(), "fuente_nombre": nombre, "es_ejemplo": fuente_activa() == "demo",
        "plazo_oficina": PLAZO_OFICINA, "actualizado": datetime.now(ZONA).isoformat(timespec="seconds"),
    }
