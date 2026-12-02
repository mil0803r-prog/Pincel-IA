"""Panel de utilidad de pedidos contra entrega (ventas, devoluciones, utilidad esperada y gráficos).

Los números salen de una lista de pedidos NORMALIZADOS, venga de donde venga (Aliclick, Dropi, datos de ejemplo...).
Para conectar una fuente nueva basta con escribir una función que devuelva esa lista (ver `FUENTES`).

Pedido normalizado:
    {"id": str, "fecha": "YYYY-MM-DD", "fecha_entrega": "YYYY-MM-DD" | "", "estado": "entregado" | "en_curso" | "devuelto" | "cancelado",
     "venta": int (lo que paga el cliente), "costo": int (costo del proveedor), "flete": int}
"""

from __future__ import annotations

import os
import random
from datetime import date, datetime, timedelta, timezone

from . import config
from .db import Invalido, conexion

ZONA = timezone(timedelta(hours=-5))  # Colombia
ESTADOS = ("entregado", "en_curso", "devuelto", "cancelado")
MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]
PERIODOS = {"mes_actual": "Este mes", "mes_anterior": "Mes anterior", "30d": "Últimos 30 días", "todo": "Todo el historial"}


def hoy() -> date:
    return datetime.now(ZONA).date()


# ---------------------------------------------------------------- fuentes de pedidos

def _demo() -> list[dict]:
    """Pedidos de ejemplo, estables durante el día, para ver el panel antes de conectar la fuente real."""
    azar = random.Random(hoy().toordinal())
    pedidos = []
    for n in range(70):
        creado = hoy() - timedelta(days=azar.randint(0, 80))
        estado = azar.choices(ESTADOS, weights=[45, 22, 23, 10])[0]
        venta = azar.choice([59900, 89900, 99900, 119900, 149900])
        entrega = creado + timedelta(days=azar.randint(2, 6)) if estado == "entregado" else None
        if entrega and entrega > hoy():
            estado, entrega = "en_curso", None
        pedidos.append({
            "id": f"D{1000 + n}", "fecha": creado.isoformat(), "fecha_entrega": entrega.isoformat() if entrega else "",
            "estado": estado, "venta": venta, "costo": round(venta * azar.uniform(0.35, 0.5), -2), "flete": azar.choice([12000, 15000, 18000]),
        })
    return pedidos


def _aliclick() -> list[dict]:
    """Conector de Aliclick. PENDIENTE: falta la documentación de su API (dirección, autenticación y nombres de campos).

    Qué hay que completar cuando se tenga:
      1. Pedir los pedidos con `ALICLICK_API_URL` y `ALICLICK_API_KEY` (variables del servidor).
      2. Convertir cada pedido de Aliclick al formato normalizado con `_normalizar_aliclick`.
    """
    if not (os.environ.get("ALICLICK_API_URL") and os.environ.get("ALICLICK_API_KEY")):
        raise Invalido("Falta conectar Aliclick: define ALICLICK_API_URL y ALICLICK_API_KEY en las variables del servidor.")
    raise Invalido("El conector de Aliclick aún no está terminado: falta la documentación de su API para mapear los pedidos.")


def _normalizar_aliclick(crudo: dict) -> dict:  # pragma: no cover - se completa con la documentación
    raise NotImplementedError


FUENTES = {"demo": ("Datos de ejemplo", _demo), "aliclick": ("Aliclick", _aliclick)}


def fuente_activa() -> str:
    f = os.environ.get("PINCEL_FUENTE_PEDIDOS", "demo").strip().lower()
    return f if f in FUENTES else "demo"


# ---------------------------------------------------------------- configuración (costo por devolución)

def obtener_costo_devolucion() -> int | None:
    with conexion() as con:
        f = con.execute("SELECT valor FROM ajustes WHERE clave = 'costo_devolucion'").fetchone()
    return int(f["valor"]) if f and f["valor"].isdigit() else None


def guardar_costo_devolucion(valor) -> int | None:
    texto = "".join(ch for ch in str(valor if valor is not None else "") if ch.isdigit())
    with conexion() as con:
        if not texto:
            con.execute("DELETE FROM ajustes WHERE clave = 'costo_devolucion'")
            return None
        if int(texto) > 10_000_000:
            raise Invalido("Ese costo no es válido.")
        con.execute(
            "INSERT INTO ajustes (clave, valor) VALUES ('costo_devolucion', ?) ON CONFLICT (clave) DO UPDATE SET valor = EXCLUDED.valor",
            (texto,),
        )
    return int(texto)


# ---------------------------------------------------------------- cálculo

def _rango(periodo: str) -> tuple[date | None, date | None, str]:
    h = hoy()
    if periodo == "mes_actual":
        return h.replace(day=1), h, f"{MESES[h.month - 1]} {h.year}"
    if periodo == "mes_anterior":
        fin = h.replace(day=1) - timedelta(days=1)
        return fin.replace(day=1), fin, f"{MESES[fin.month - 1]} {fin.year}"
    if periodo == "30d":
        return h - timedelta(days=29), h, "últimos 30 días"
    return None, None, "todo el historial"


def _utilidad(p: dict) -> int:
    return p["venta"] - p["costo"] - p["flete"]


def _d(valor: str) -> date | None:
    try:
        return date.fromisoformat(valor) if valor else None
    except ValueError:
        return None


def calcular(pedidos: list[dict], periodo: str, costo_devolucion: int | None) -> dict:
    desde, hasta, etiqueta = _rango(periodo)
    en_periodo = [p for p in pedidos if (d := _d(p["fecha"])) and (desde is None or desde <= d <= hasta)]
    por = {e: [p for p in en_periodo if p["estado"] == e] for e in ESTADOS}
    entregados, curso, devueltos, cancelados = por["entregado"], por["en_curso"], por["devuelto"], por["cancelado"]

    ventas = sum(p["venta"] for p in entregados)
    utilidad = sum(_utilidad(p) for p in entregados)
    resueltos = len(entregados) + len(devueltos)
    descuento = len(devueltos) * costo_devolucion if costo_devolucion is not None else None
    kpis = {
        "utilidad_entregados": utilidad,
        "ventas_entregadas": ventas, "entregados": len(entregados),
        "ticket_promedio": round(ventas / len(entregados)) if entregados else 0,
        "pedidos": len(en_periodo), "en_curso": len(curso),
        "tasa_entrega": round(100 * len(entregados) / resueltos) if resueltos else None, "devueltos": len(devueltos),
        "cancelados": len(cancelados),
        "por_cobrar": sum(p["venta"] for p in curso),
        "utilidad_esperada": sum(_utilidad(p) for p in curso),
        "utilidad_por_entregado": round(utilidad / len(entregados)) if entregados else 0,
        "pct_devueltos": round(100 * len(devueltos) / resueltos) if resueltos else None,
        "valor_devuelto": sum(p["venta"] for p in devueltos),
        "descuento_devoluciones": descuento,
        "utilidad_neta": utilidad - descuento if descuento is not None else None,
    }

    # gráficos: siempre los últimos 30 días y 12 semanas (lunes a domingo), como en el panel de referencia
    h = hoy()
    dias = [h - timedelta(days=29 - i) for i in range(30)]
    inicio_semana = h - timedelta(days=h.weekday())
    semanas = [inicio_semana - timedelta(weeks=11 - i) for i in range(12)]

    def serie(claves: list[date], ancho: int, formato) -> list[dict]:
        out = {k: {"etiqueta": formato(k), "ventas": 0, "utilidad": 0, "pedidos": 0} for k in claves}
        for p in pedidos:
            creado = _d(p["fecha"])
            entrega = _d(p["fecha_entrega"]) or creado
            if creado:
                k = creado if ancho == 1 else creado - timedelta(days=creado.weekday())
                if k in out:
                    out[k]["pedidos"] += 1
            if p["estado"] == "entregado" and entrega:
                k = entrega if ancho == 1 else entrega - timedelta(days=entrega.weekday())
                if k in out:
                    out[k]["ventas"] += p["venta"]
                    out[k]["utilidad"] += _utilidad(p)
        return list(out.values())

    return {
        "periodo": periodo, "periodo_etiqueta": etiqueta, "kpis": kpis,
        "por_dia": serie(dias, 1, lambda d: f"{d.day} {MESES[d.month - 1][:3]}"),
        "por_semana": serie(semanas, 7, lambda d: f"sem. {d.day} {MESES[d.month - 1][:3]}"),
    }


def resumen(periodo: str = "mes_anterior") -> dict:
    if periodo not in PERIODOS:
        raise Invalido("Ese período no existe.")
    nombre, funcion = FUENTES[fuente_activa()]
    datos = calcular(funcion(), periodo, obtener_costo_devolucion())
    return {
        **datos, "fuente": fuente_activa(), "fuente_nombre": nombre, "es_ejemplo": fuente_activa() == "demo",
        "periodos": [{"id": k, "nombre": v} for k, v in PERIODOS.items()],
        "costo_devolucion": obtener_costo_devolucion(), "actualizado": datetime.now(ZONA).isoformat(timespec="seconds"),
    }
