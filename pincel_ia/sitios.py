"""Constructor de sitios: landings y tiendas.

Un sitio es un documento JSON (tema + ajustes + bloques) que `sitio_render` convierte en una página HTML estática.
Aquí viven las plantillas, la validación del contenido, los envíos de formularios y las imágenes subidas.
"""

from __future__ import annotations

import copy
import hashlib
import hmac
import json
import re
import secrets
import time

from . import archivos, config, db
from .db import Invalido, NoEncontrado, ahora, conexion, nuevo_id
from .sitio_render import BLOQUES, FUENTES, HEX, TEMA_BASE, render, slug_de

MAX_CONTENIDO = 400_000
IMAGENES_CLAVES = {"imagen", "foto", "og_imagen", "imagen_antes", "imagen_despues"}


def _id(prefijo: str = "b") -> str:
    return prefijo + secrets.token_hex(4)


# ---------------------------------------------------------------- plantillas

def _b(tipo: str, **datos) -> dict:
    return {"id": _id(), "tipo": tipo, "datos": datos}


def _plantilla_landing() -> dict:
    return {
        "tema": {**TEMA_BASE},
        "ajustes": {
            "titulo_seo": "", "descripcion": "Pide hoy y paga al recibir en la puerta de tu casa.", "idioma": "es",
            "whatsapp": "", "whatsapp_mensaje": "Hola, quiero más información.", "whatsapp_confirmar": True,
            "barra_fija": "Pedir ahora · Paga al recibir", "pixel_meta": "", "pixel_tiktok": "", "ga4": "",
            "turnstile_sitekey": "", "indexar": True,
        },
        "bloques": [
            _b("aviso", texto="🚚 Envío gratis · Paga al recibir en tu casa"),
            _b("hero", insignia="Oferta por tiempo limitado", titular="El producto que tu familia estaba esperando",
               subtitulo="Resultados reales, entrega rápida y pago contra entrega: solo pagas cuando lo recibes.",
               puntos=[{"texto": "Pago contra entrega: sin riesgos"}, {"texto": "Envío gratis a todo el país"}, {"texto": "Garantía de satisfacción"}],
               boton="Quiero el mío ahora", enlace="#pedido", nota="Quedan pocas unidades con este precio.", imagen="", alineacion="izquierda"),
            _b("beneficios", titulo="¿Por qué elegirlo?", items=[
                {"icono": "⚡", "titulo": "Resultados rápidos", "texto": "Notarás la diferencia desde los primeros días de uso."},
                {"icono": "🛡️", "titulo": "Calidad garantizada", "texto": "Materiales seleccionados y control de calidad en cada pedido."},
                {"icono": "💳", "titulo": "Paga al recibir", "texto": "Sin tarjetas ni adelantos: pagas cuando lo tienes en tus manos."},
            ]),
            _b("oferta", titulo="Todo lo que incluye tu pedido", descripcion="Describe aquí el producto, para qué sirve y qué lo hace diferente.",
               puntos=[{"texto": "Producto original y sellado"}, {"texto": "Instrucciones de uso incluidas"}, {"texto": "Soporte por WhatsApp"}],
               precio="$ 89.900", precio_antes="$ 159.900", ahorro="Ahorras 44%", escasez="Últimas unidades disponibles",
               boton="Pedir ahora", enlace="#pedido", imagen=""),
            _b("testimonios", titulo="Lo que dicen nuestros clientes", items=[
                {"nombre": "María G.", "lugar": "Medellín", "estrellas": 5, "texto": "Llegó en dos días y es justo lo que esperaba. ¡Lo recomiendo!", "foto": ""},
                {"nombre": "Carlos R.", "lugar": "Bogotá", "estrellas": 5, "texto": "Pagué al recibir y la atención fue excelente de principio a fin.", "foto": ""},
                {"nombre": "Laura P.", "lugar": "Cali", "estrellas": 5, "texto": "Superó mis expectativas, ya pedí otro para regalar.", "foto": ""},
            ]),
            _b("garantia", titulo="Compra sin riesgos", texto="Si tu pedido no llega en buen estado, lo cambiamos sin costo.",
               items=[{"icono": "🚚", "texto": "Envío gratis"}, {"icono": "💵", "texto": "Pago contra entrega"}, {"icono": "🔄", "texto": "Cambio garantizado"}, {"icono": "💬", "texto": "Soporte por WhatsApp"}]),
            _b("cuenta", texto="La oferta termina en", minutos=15, boton="Aprovechar la oferta", enlace="#pedido"),
            _b("formulario", titulo="Haz tu pedido ahora", subtitulo="Déjanos tus datos y te llamamos para confirmar. Pagas al recibir.",
               campos={"nombre": True, "telefono": True, "ciudad": True, "direccion": True, "correo": False, "notas": False},
               ofertas=[{"etiqueta": "1 unidad", "precio": "$ 89.900"}, {"etiqueta": "2 unidades (más vendido)", "precio": "$ 149.900"}, {"etiqueta": "3 unidades", "precio": "$ 199.900"}],
               boton="Confirmar mi pedido", pago="Pago contra entrega: pagas cuando recibes.", entrega=True,
               exito="Un asesor te contactará en los próximos minutos para confirmar tu pedido."),
            _b("faq", titulo="Preguntas frecuentes", items=[
                {"pregunta": "¿Cómo pago?", "respuesta": "Pagas en efectivo cuando el mensajero te entrega el pedido."},
                {"pregunta": "¿Cuánto tarda en llegar?", "respuesta": "Entre 2 y 5 días hábiles según tu ciudad."},
                {"pregunta": "¿Y si no me gusta?", "respuesta": "Escríbenos por WhatsApp y lo resolvemos: cambio o devolución según el caso."},
                {"pregunta": "¿El envío tiene costo?", "respuesta": "No, el envío es gratis."},
            ]),
            _b("pie", texto="© Tu marca. Todos los derechos reservados.", enlaces=[]),
        ],
    }


def _plantilla_tienda() -> dict:
    base = _plantilla_landing()
    base["ajustes"]["barra_fija"] = ""
    base["ajustes"]["descripcion"] = "Nuestros productos más vendidos, con envío a todo el país."
    base["bloques"] = [
        _b("aviso", texto="🎁 Envío gratis en compras superiores a $ 150.000"),
        _b("hero", insignia="Nueva colección", titular="Encuentra lo que necesitas, al mejor precio",
           subtitulo="Productos seleccionados, entrega rápida y atención por WhatsApp.", boton="Ver productos", enlace="#productos",
           puntos=[], nota="", imagen="", alineacion="centro"),
        _b("productos", titulo="Los más vendidos", items=[
            {"nombre": f"Producto {n}", "imagen": "", "precio": f"$ {p}.900", "precio_antes": f"$ {p + 40}.900", "etiqueta": et, "enlace": "", "boton": "Pedir por WhatsApp"}
            for n, p, et in ((1, 49, "Oferta"), (2, 59, ""), (3, 69, "Nuevo"), (4, 79, ""))
        ]),
        _b("beneficios", titulo="Compra con confianza", items=[
            {"icono": "🚚", "titulo": "Envíos a todo el país", "texto": "Despachamos en 24 horas."},
            {"icono": "💳", "titulo": "Paga como prefieras", "texto": "Contra entrega o transferencia."},
            {"icono": "💬", "titulo": "Atención personalizada", "texto": "Te asesoramos por WhatsApp."},
        ]),
        _b("testimonios", titulo="Clientes felices", items=base["bloques"][4]["datos"]["items"]),
        _b("faq", titulo="Preguntas frecuentes", items=base["bloques"][-2]["datos"]["items"]),
        _b("pie", texto="© Tu tienda. Todos los derechos reservados.", enlaces=[]),
    ]
    return base


def _plantilla_captacion() -> dict:
    base = _plantilla_landing()
    base["ajustes"]["barra_fija"] = "Quiero más información"
    base["bloques"] = [
        _b("hero", insignia="Cupos limitados", titular="Descubre cómo lograrlo en pocos pasos",
           subtitulo="Déjanos tus datos y recibe la información completa por WhatsApp.", boton="Quiero información", enlace="#pedido",
           puntos=[{"texto": "Sin compromiso"}, {"texto": "Respuesta en minutos"}], nota="", imagen="", alineacion="centro"),
        _b("beneficios", titulo="Lo que obtienes", items=base["bloques"][2]["datos"]["items"]),
        _b("formulario", titulo="Recibe la información", subtitulo="Te escribimos hoy mismo.",
           campos={"nombre": True, "telefono": True, "correo": True, "ciudad": False, "direccion": False, "notas": False},
           ofertas=[], boton="Quiero información", pago="Tus datos están protegidos.", entrega=False,
           exito="¡Gracias! Te escribiremos muy pronto."),
        _b("faq", titulo="Preguntas frecuentes", items=base["bloques"][-2]["datos"]["items"][:3]),
        _b("pie", texto="© Tu marca.", enlaces=[]),
    ]
    return base


def _plantilla_vacia() -> dict:
    base = _plantilla_landing()
    base["bloques"] = [_b("hero", insignia="", titular="Tu titular aquí", subtitulo="", boton="Contáctanos", enlace="#", puntos=[], nota="", imagen="", alineacion="centro")]
    return base



def _plantilla_producto() -> dict:
    """Página de producto: galería, caja de compra con paquetes, reseñas, comparativa y pedido."""
    base = _plantilla_landing()
    base["ajustes"]["barra_fija"] = "Comprar ahora · Paga al recibir"
    base["ajustes"]["descripcion"] = "Compra online con envío gratis y pago contra entrega."
    base["bloques"] = [
        _b("aviso", texto="🚚 Envío gratis · Paga al recibir · Garantía de 30 días"),
        _b("producto", titulo="Nombre de tu producto", calificacion="4.8", resenas="1.248",
           descripcion="Una frase clara de qué es y qué problema resuelve.",
           imagenes=[{"imagen": ""}], precio="$ 89.900", precio_antes="$ 159.900", ahorro="Ahorras 44%",
           puntos=[{"texto": "Beneficio principal en pocas palabras"}, {"texto": "Segundo beneficio importante"}, {"texto": "Tercer beneficio o garantía"}],
           paquetes=[{"etiqueta": "1 unidad", "precio": "$ 89.900", "destacado": ""},
                     {"etiqueta": "2 unidades", "precio": "$ 149.900", "destacado": "Más vendido"},
                     {"etiqueta": "3 unidades", "precio": "$ 199.900", "destacado": "Mejor precio"}],
           stock_texto="Quedan pocas unidades con este precio", stock_pct=22, boton="Comprar ahora", enlace="#pedido",
           sellos=[{"icono": "🚚", "texto": "Envío gratis"}, {"icono": "💵", "texto": "Paga al recibir"}, {"icono": "🔄", "texto": "Garantía 30 días"}]),
        _b("beneficios", titulo="Por qué te va a encantar", items=base["bloques"][2]["datos"]["items"]),
        _b("antes_despues", titulo="Resultados que se ven", texto="Sube aquí fotos reales de tus clientes.", imagen_antes="", imagen_despues=""),
        _b("pasos", titulo="Cómo se usa", items=[
            {"titulo": "Recíbelo en casa", "texto": "Pides hoy y pagas cuando llega."},
            {"titulo": "Úsalo según las instrucciones", "texto": "Viene con una guía fácil de seguir."},
            {"titulo": "Disfruta los resultados", "texto": "Si no te convence, te ayudamos por WhatsApp."}]),
        _b("calificaciones", titulo="Opiniones de clientes", promedio="4.8", total="1.248",
           barras=[{"estrellas": 5, "pct": 86}, {"estrellas": 4, "pct": 9}, {"estrellas": 3, "pct": 3}, {"estrellas": 2, "pct": 1}, {"estrellas": 1, "pct": 1}]),
        _b("testimonios", titulo="Lo que dicen quienes ya lo tienen", items=base["bloques"][4]["datos"]["items"]),
        _b("comparativa", titulo="Por qué elegirnos", etiqueta_nosotros="Nosotros", etiqueta_otros="Otros", items=[
            {"caracteristica": "Pago contra entrega", "nosotros": True, "otros": False},
            {"caracteristica": "Envío gratis", "nosotros": True, "otros": False},
            {"caracteristica": "Garantía de 30 días", "nosotros": True, "otros": False},
            {"caracteristica": "Soporte por WhatsApp", "nosotros": True, "otros": True}]),
        _b("garantia", titulo="Compra sin riesgos", texto="Si no llega en buen estado, lo cambiamos sin costo.", items=base["bloques"][5]["datos"]["items"]),
        _b("formulario", titulo="Haz tu pedido ahora", subtitulo="Déjanos tus datos y te llamamos para confirmar.",
           campos={"nombre": True, "telefono": True, "ciudad": True, "direccion": True, "correo": False, "notas": False},
           ofertas=[{"etiqueta": "1 unidad", "precio": "$ 89.900"}, {"etiqueta": "2 unidades", "precio": "$ 149.900"}, {"etiqueta": "3 unidades", "precio": "$ 199.900"}],
           boton="Confirmar mi pedido", pago="Pago contra entrega: pagas cuando recibes.", entrega=True,
           exito="Un asesor te contactará en los próximos minutos para confirmar tu pedido."),
        _b("faq", titulo="Preguntas frecuentes", items=base["bloques"][-2]["datos"]["items"]),
        _b("pie", texto="© Tu marca. Todos los derechos reservados.", enlaces=[]),
    ]
    return base


PLANTILLAS = {
    "landing": ("Landing de venta (contra entrega)", "Oferta, testimonios, cuenta regresiva y formulario de pedido.", _plantilla_landing),
    "producto": ("Página de producto (premium)", "Galería, paquetes, stock, reseñas, comparativa y pedido: como las mejores tiendas.", _plantilla_producto),
    "tienda": ("Tienda con catálogo", "Catálogo de productos con pedido por WhatsApp.", _plantilla_tienda),
    "captacion": ("Captación de contactos", "Una página corta para recoger datos de clientes.", _plantilla_captacion),
    "vacia": ("En blanco", "Empieza desde cero y agrega los bloques que quieras.", _plantilla_vacia),
}


def lista_plantillas() -> list[dict]:
    return [{"id": k, "nombre": v[0], "descripcion": v[1]} for k, v in PLANTILLAS.items()]


# ---------------------------------------------------------------- validación

def _texto(v, largo: int) -> str:
    return str(v if v is not None else "")[:largo]


def _limpiar_datos(valor, profundidad: int = 0):
    """Solo tipos simples y estructuras acotadas: nada raro llega a la base ni al renderizador."""
    if profundidad > 4:
        return None
    if isinstance(valor, dict):
        return {_texto(k, 40): _limpiar_datos(v, profundidad + 1) for k, v in list(valor.items())[:60]}
    if isinstance(valor, list):
        return [_limpiar_datos(v, profundidad + 1) for v in valor[:60]]
    if isinstance(valor, bool) or valor is None:
        return valor
    if isinstance(valor, (int, float)):
        return valor
    return _texto(valor, 6000)


def validar_contenido(c) -> dict:
    if not isinstance(c, dict):
        raise Invalido("El contenido del sitio no es válido.")
    tema_in = c.get("tema") if isinstance(c.get("tema"), dict) else {}
    tema = {**TEMA_BASE}
    for k in ("color", "acento"):
        if isinstance(tema_in.get(k), str) and HEX.match(tema_in[k]):
            tema[k] = tema_in[k]
    if tema_in.get("modo") in ("claro", "oscuro"):
        tema["modo"] = tema_in["modo"]
    if tema_in.get("fuente") in FUENTES:
        tema["fuente"] = tema_in["fuente"]
    try:
        tema["radio"] = max(0, min(32, int(tema_in.get("radio", TEMA_BASE["radio"]))))
    except (TypeError, ValueError):
        pass
    aj_in = c.get("ajustes") if isinstance(c.get("ajustes"), dict) else {}
    ajustes = {k: (v if isinstance(v, bool) else _texto(v, 300)) for k, v in list(aj_in.items())[:40] if isinstance(k, str)}
    bloques = []
    vistos: set[str] = set()
    for b in (c.get("bloques") if isinstance(c.get("bloques"), list) else [])[:80]:
        if not isinstance(b, dict) or b.get("tipo") not in BLOQUES:
            continue
        bid = re.sub(r"[^a-zA-Z0-9_-]", "", _texto(b.get("id"), 24)) or _id()
        if bid in vistos:
            bid = _id()
        vistos.add(bid)
        bloques.append({"id": bid, "tipo": b["tipo"], "datos": _limpiar_datos(b.get("datos") if isinstance(b.get("datos"), dict) else {})})
    limpio = {"tema": tema, "ajustes": ajustes, "bloques": bloques}
    if len(json.dumps(limpio, ensure_ascii=False)) > MAX_CONTENIDO:
        raise Invalido("El sitio es demasiado grande. Quita contenido o bloques.")
    return limpio


# ---------------------------------------------------------------- CRUD

def _fila_dict(f, completo: bool = False) -> dict:
    contenido = json.loads(f["contenido"])
    d = {
        "id": f["id"], "nombre": f["nombre"], "slug": f["slug"], "plantilla": f["plantilla"],
        "publicado": bool(f["publicado"]), "creado": f["creado"], "actualizado": f["actualizado"],
        "url_publica": f"{config.URL_PUBLICA}/s/{f['slug']}",
    }
    if completo:
        d["contenido"] = contenido
        d["secreto"] = f["secreto"]
        d["webhook"] = f"{config.URL_PUBLICA}/api/f/{f['id']}"
    else:
        d["portada"] = _portada(contenido)
    return d


def _portada(contenido: dict) -> str | None:
    for b in contenido.get("bloques", []):
        for clave in ("imagen",):
            v = (b.get("datos") or {}).get(clave)
            if isinstance(v, str) and v:
                return v
        for it in (b.get("datos") or {}).get("items", []) or []:
            if isinstance(it, dict) and isinstance(it.get("imagen"), str) and it["imagen"]:
                return it["imagen"]
    return None


def _slug_unico(con, base: str, excepto: str | None = None) -> str:
    base = slug_de(base)
    candidato, n = base, 1
    while True:
        f = con.execute("SELECT id FROM sitios WHERE slug = ?", (candidato,)).fetchone()
        if not f or f["id"] == excepto:
            return candidato
        n += 1
        candidato = f"{base}-{n}"


def crear_sitio(nombre: str, plantilla: str = "landing") -> dict:
    nombre = nombre.strip()[:80]
    if not nombre:
        raise Invalido("Escribe un nombre para el sitio.")
    if plantilla not in PLANTILLAS:
        raise Invalido("Esa plantilla no existe.")
    contenido = PLANTILLAS[plantilla][2]()
    contenido["ajustes"]["titulo_seo"] = nombre
    t = ahora()
    sid = nuevo_id()
    with conexion() as con:
        slug = _slug_unico(con, nombre)
        con.execute(
            "INSERT INTO sitios (id, nombre, slug, plantilla, contenido, secreto, publicado, creado, actualizado) VALUES (?,?,?,?,?,?,0,?,?)",
            (sid, nombre, slug, plantilla, json.dumps(contenido, ensure_ascii=False), secrets.token_urlsafe(24), t, t),
        )
    return obtener_sitio(sid)


def listar_sitios() -> list[dict]:
    with conexion() as con:
        filas = con.execute("SELECT * FROM sitios ORDER BY actualizado DESC").fetchall()
        conteos = {
            r["sitio_id"]: (r["total"], r["nuevos"])
            for r in con.execute("SELECT sitio_id, COUNT(*) AS total, SUM(CASE WHEN leido = 0 THEN 1 ELSE 0 END) AS nuevos FROM sitio_envios GROUP BY sitio_id").fetchall()
        }
    salida = []
    for f in filas:
        d = _fila_dict(f)
        total, nuevos = conteos.get(f["id"], (0, 0))
        d["envios"], d["envios_nuevos"] = total, int(nuevos or 0)
        salida.append(d)
    return salida


def obtener_sitio(sid: str) -> dict:
    with conexion() as con:
        f = con.execute("SELECT * FROM sitios WHERE id = ?", (sid,)).fetchone()
        if f is None:
            raise NoEncontrado("Ese sitio no existe.")
        nuevos = con.execute("SELECT COUNT(*) FROM sitio_envios WHERE sitio_id = ? AND leido = 0", (sid,)).fetchone()[0]
    d = _fila_dict(f, completo=True)
    d["envios_nuevos"] = nuevos
    return d


def obtener_por_slug(slug: str) -> dict | None:
    with conexion() as con:
        f = con.execute("SELECT * FROM sitios WHERE slug = ?", (slug,)).fetchone()
    return _fila_dict(f, completo=True) if f else None


def actualizar_sitio(sid: str, cambios: dict) -> dict:
    sets, vals = [], []
    with conexion() as con:
        f = con.execute("SELECT id FROM sitios WHERE id = ?", (sid,)).fetchone()
        if f is None:
            raise NoEncontrado("Ese sitio no existe.")
        if "nombre" in cambios:
            n = _texto(cambios["nombre"], 80).strip()
            if not n:
                raise Invalido("El nombre no puede estar vacío.")
            sets.append("nombre = ?"); vals.append(n)
        if "slug" in cambios:
            s = slug_de(_texto(cambios["slug"], 40))
            sets.append("slug = ?"); vals.append(_slug_unico(con, s, excepto=sid))
        if "contenido" in cambios:
            sets.append("contenido = ?"); vals.append(json.dumps(validar_contenido(cambios["contenido"]), ensure_ascii=False))
        if "publicado" in cambios:
            sets.append("publicado = ?"); vals.append(1 if cambios["publicado"] else 0)
        if sets:
            sets.append("actualizado = ?"); vals.append(ahora())
            con.execute(f"UPDATE sitios SET {', '.join(sets)} WHERE id = ?", (*vals, sid))
    return obtener_sitio(sid)


def duplicar_sitio(sid: str) -> dict:
    o = obtener_sitio(sid)
    contenido = copy.deepcopy(o["contenido"])
    for b in contenido["bloques"]:
        b["id"] = _id()
    nuevo = nuevo_id()
    t = ahora()
    with conexion() as con:
        slug = _slug_unico(con, o["slug"] + "-copia")
        con.execute(
            "INSERT INTO sitios (id, nombre, slug, plantilla, contenido, secreto, publicado, creado, actualizado) VALUES (?,?,?,?,?,?,0,?,?)",
            (nuevo, f"{o['nombre']} (copia)"[:80], slug, o["plantilla"], json.dumps(contenido, ensure_ascii=False), secrets.token_urlsafe(24), t, t),
        )
    return obtener_sitio(nuevo)


def eliminar_sitio(sid: str) -> None:
    with conexion() as con:
        medios = con.execute("SELECT archivo, miniatura FROM sitio_medios WHERE sitio_id = ?", (sid,)).fetchall()
        n = con.execute("DELETE FROM sitios WHERE id = ?", (sid,)).rowcount
        if not n:
            raise NoEncontrado("Ese sitio no existe.")
    for m in medios:  # los archivos subidos solo para este sitio se borran con él
        archivos.borrar(m["archivo"], m["miniatura"])


# ---------------------------------------------------------------- imágenes del sitio

def guardar_medio(sid: str, datos: bytes) -> dict:
    obtener_sitio(sid)
    info = archivos.procesar(datos)
    mid = info["id"]
    try:
        with conexion() as con:
            con.execute(
                "INSERT INTO sitio_medios (id, sitio_id, archivo, miniatura, ancho, alto, bytes, creado) VALUES (?,?,?,?,?,?,?,?)",
                (mid, sid, info["archivo"], info["miniatura"], info["ancho"], info["alto"], info["bytes"], ahora()),
            )
    except Exception:
        archivos.borrar(info["archivo"], info["miniatura"])
        raise
    return _medio_dict(info["archivo"], info["miniatura"], info["ancho"], info["alto"], mid)


def _medio_dict(archivo: str, miniatura: str, ancho: int, alto: int, mid: str) -> dict:
    return {"id": mid, "url": f"/i/{archivo}", "miniatura": f"/i/t/{miniatura}", "ancho": ancho, "alto": alto}


def listar_medios(sid: str) -> list[dict]:
    with conexion() as con:
        filas = con.execute("SELECT * FROM sitio_medios WHERE sitio_id = ? ORDER BY creado DESC", (sid,)).fetchall()
    return [_medio_dict(f["archivo"], f["miniatura"], f["ancho"], f["alto"], f["id"]) for f in filas]


def quitar_medio(sid: str, mid: str) -> None:
    with conexion() as con:
        f = con.execute("SELECT archivo, miniatura FROM sitio_medios WHERE id = ? AND sitio_id = ?", (mid, sid)).fetchone()
        if f is None:
            raise NoEncontrado("Esa imagen no existe.")
        con.execute("DELETE FROM sitio_medios WHERE id = ?", (mid,))
    archivos.borrar(f["archivo"], f["miniatura"])


def nombre_de_archivo(url: str) -> str | None:
    """`/i/abc.webp` o `https://mi-app/i/abc.webp` -> `abc.webp` (solo imágenes de esta plataforma)."""
    m = re.match(r"^(https?://[^/]+)?/i/(?:t/)?([A-Za-z0-9_.\-]+)$", str(url).strip())
    if not m:
        return None
    if m.group(1) and m.group(1) != config.URL_PUBLICA.rstrip("/"):
        return None  # una imagen de otro sitio que casualmente se llama /i/...
    return m.group(2)


def dimensiones(nombre: str) -> tuple[int, int] | None:
    with conexion() as con:
        for tabla, col in (("imagenes", "archivo"), ("sitio_medios", "archivo"), ("referencias", "archivo")):
            f = con.execute(f"SELECT ancho, alto FROM {tabla} WHERE {col} = ?", (nombre,)).fetchone()
            if f:
                return int(f["ancho"]), int(f["alto"])
        f = con.execute("SELECT ancho, alto FROM landing_imagenes WHERE archivo = ?", (nombre,)).fetchone()
        if f:
            return int(f["ancho"]), int(f["alto"])
    return None


def resolver_local(url: str) -> dict:
    """Para la vista previa y la página alojada en Pincel: la imagen se sirve desde esta misma plataforma."""
    nombre = nombre_de_archivo(url)
    if not nombre:
        return {"src": url}
    info = {"src": f"/i/{nombre}"}
    dims = dimensiones(nombre)
    if dims:
        info["w"], info["h"] = dims
    return info


# ---------------------------------------------------------------- páginas

def html_vista(contenido: dict, nombre: str) -> str:
    return render(validar_contenido(contenido), nombre, modo="vista", resolver=resolver_local)


def html_publico(sitio: dict) -> str:
    return render(
        sitio["contenido"], sitio["nombre"], modo="publica", accion=f"/api/f/{sitio['id']}",
        resolver=resolver_local, base=sitio["url_publica"], sitio_id=sitio["id"],
    )


# ---------------------------------------------------------------- envíos de formularios

CAMPOS_ENVIO = ("nombre", "telefono", "correo", "ciudad", "direccion", "notas", "oferta", "pedido", "total", "metodo")


def limpiar_envio(crudo: dict) -> dict:
    """Solo los campos conocidos, recortados; el teléfono y el correo se validan. Lanza Invalido si no sirve."""
    datos: dict[str, str] = {}
    for k in CAMPOS_ENVIO:
        v = crudo.get(k)
        if isinstance(v, str) and v.strip():
            datos[k] = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f]", "", v.strip())[:2000 if k == "pedido" else 500]
    for k in ("_url", "_ref", "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "fbclid", "ttclid", "gclid"):
        v = crudo.get(k)
        if isinstance(v, str) and v.strip():
            datos[k] = v.strip()[:300]
    if datos.get("metodo") not in (None, "contra_entrega", "anticipado"):
        del datos["metodo"]
    if "telefono" in datos:
        digitos = re.sub(r"\D", "", datos["telefono"])
        if not 7 <= len(digitos) <= 15:
            raise Invalido("Escribe un número de celular válido.")
    if "correo" in datos and not re.match(r"^[^@\s]{1,100}@[^@\s]{1,100}\.[^@\s]{2,20}$", datos["correo"]):
        raise Invalido("Escribe un correo válido.")
    if "nombre" in datos and len(datos["nombre"]) < 2:
        raise Invalido("Escribe tu nombre.")
    if "telefono" not in datos and "correo" not in datos:
        raise Invalido("Déjanos un celular o un correo para contactarte.")
    return datos


def firma(secreto: str, cuerpo: bytes) -> str:
    return hmac.new(secreto.encode(), cuerpo, hashlib.sha256).hexdigest()


def firma_valida(secreto: str, cuerpo: bytes, recibida: str) -> bool:
    recibida = recibida.removeprefix("sha256=").strip().lower()
    return hmac.compare_digest(firma(secreto, cuerpo), recibida)


def hash_ip(sitio_id: str, ip: str) -> str:
    return hashlib.sha256(f"{sitio_id}|{ip}".encode()).hexdigest()[:24]


def envios_recientes(sitio_id: str, ip_hash: str, segundos: int = 600) -> int:
    from datetime import datetime, timedelta, timezone

    corte = (datetime.now(timezone.utc) - timedelta(seconds=segundos)).isoformat(timespec="seconds")
    with conexion() as con:
        return con.execute(
            "SELECT COUNT(*) FROM sitio_envios WHERE sitio_id = ? AND ip_hash = ? AND creado >= ?", (sitio_id, ip_hash, corte)
        ).fetchone()[0]


def registrar_envio(sitio_id: str, datos: dict, origen: str = "pincel", ip_hash: str = "", pais: str = "", ciudad_ip: str = "", envio_id: str | None = None) -> dict:
    """Guarda un contacto y avisa en la campanita. Si el `envio_id` ya existe (reenvío del Worker), no lo duplica."""
    eid = envio_id or nuevo_id()
    with conexion() as con:
        sitio = con.execute("SELECT nombre FROM sitios WHERE id = ?", (sitio_id,)).fetchone()
        if sitio is None:
            raise NoEncontrado("Ese sitio no existe.")
        previo = con.execute("SELECT id FROM sitio_envios WHERE id = ?", (eid,)).fetchone()
        if previo:
            return {"id": eid, "duplicado": True}
        con.execute(
            "INSERT INTO sitio_envios (id, sitio_id, creado, datos, pais, ciudad_ip, origen, ip_hash, leido) VALUES (?,?,?,?,?,?,?,?,0)",
            (eid, sitio_id, ahora(), json.dumps(datos, ensure_ascii=False), pais[:8], ciudad_ip[:80], origen, ip_hash),
        )
        resumen = datos.get("nombre") or datos.get("telefono") or datos.get("correo") or "Nuevo contacto"
        db._notificar(con, "lead", "web", None, sitio["nombre"], f"{sitio['nombre']} · {resumen}", 1, agrupar=True, landing_id=sitio_id)
    return {"id": eid, "duplicado": False}


def _envio_dict(f) -> dict:
    return {
        "id": f["id"], "creado": f["creado"], "datos": json.loads(f["datos"]), "pais": f["pais"],
        "ciudad_ip": f["ciudad_ip"], "origen": f["origen"], "leido": bool(f["leido"]),
    }


def listar_envios(sitio_id: str, limite: int = 500) -> dict:
    with conexion() as con:
        filas = con.execute("SELECT * FROM sitio_envios WHERE sitio_id = ? ORDER BY creado DESC LIMIT ?", (sitio_id, limite)).fetchall()
        total = con.execute("SELECT COUNT(*) FROM sitio_envios WHERE sitio_id = ?", (sitio_id,)).fetchone()[0]
    return {"total": total, "items": [_envio_dict(f) for f in filas]}


def marcar_envios_leidos(sitio_id: str) -> None:
    with conexion() as con:
        con.execute("UPDATE sitio_envios SET leido = 1 WHERE sitio_id = ? AND leido = 0", (sitio_id,))


def eliminar_envio(sitio_id: str, eid: str) -> None:
    with conexion() as con:
        con.execute("DELETE FROM sitio_envios WHERE id = ? AND sitio_id = ?", (eid, sitio_id))


def csv_envios(sitio_id: str) -> str:
    import csv
    import io

    envios = listar_envios(sitio_id, limite=100000)["items"]
    columnas = list(CAMPOS_ENVIO) + ["_url", "utm_source", "utm_campaign"]
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["fecha", *columnas, "pais"])
    for x in reversed(envios):
        # una celda que empieza con = o @ (o +/- seguido de letra) se interpretaría como fórmula al abrirla en Excel
        fila = [("'" + v if re.match(r"^([=@]|[+\-](?!\d))", v) else v) for v in (str(x["datos"].get(c, "")) for c in columnas)]
        w.writerow([x["creado"], *fila, x["pais"]])
    return buf.getvalue()


# ---------------------------------------------------------------- publicación en Cloudflare

def cf_estado(sid: str) -> dict:
    """Estado de la publicación automática. Nunca devuelve los secretos: solo si están definidos."""
    from . import cloudflare_api

    obtener_sitio(sid)
    with conexion() as con:
        f = con.execute("SELECT * FROM sitio_cf WHERE sitio_id = ?", (sid,)).fetchone()
    return {
        "configurado": cloudflare_api.configurado(),
        "admin_key": bool(f and f["admin_key"]), "turnstile_secret": bool(f and f["turnstile_secret"]),
        "auto": bool(f and f["auto"]), "url": f["url"] if f else "", "admin_url": (f["url"] + "/admin") if f and f["url"] else "",
        "publicado_en": f["publicado_en"] if f else "", "ultimo_error": f["ultimo_error"] if f else "",
    }


def cf_guardar(sid: str, cambios: dict) -> dict:
    obtener_sitio(sid)
    with conexion() as con:
        con.execute("INSERT INTO sitio_cf (sitio_id) VALUES (?) ON CONFLICT (sitio_id) DO NOTHING", (sid,))
        if "admin_key" in cambios:
            clave = _texto(cambios["admin_key"], 200).strip()
            if clave and len(clave) < 8:
                raise Invalido("La clave del panel de pedidos debe tener al menos 8 caracteres.")
            if clave:
                con.execute("UPDATE sitio_cf SET admin_key = ? WHERE sitio_id = ?", (clave, sid))
        if "turnstile_secret" in cambios:
            con.execute("UPDATE sitio_cf SET turnstile_secret = ? WHERE sitio_id = ?", (_texto(cambios["turnstile_secret"], 200).strip(), sid))
        if "auto" in cambios:
            con.execute("UPDATE sitio_cf SET auto = ? WHERE sitio_id = ?", (1 if cambios["auto"] else 0, sid))
    return cf_estado(sid)


def cf_publicar(sid: str) -> dict:
    from . import cloudflare_api

    sitio = obtener_sitio(sid)
    with conexion() as con:
        f = con.execute("SELECT * FROM sitio_cf WHERE sitio_id = ?", (sid,)).fetchone()
    if not f or not f["admin_key"]:
        raise Invalido("Define primero la clave de tu panel de pedidos (mínimo 8 caracteres).")
    try:
        r = cloudflare_api.publicar(sitio, {"ADMIN_KEY": f["admin_key"], "TURNSTILE_SECRET": f["turnstile_secret"]})
    except cloudflare_api.CFError as e:
        with conexion() as con:
            con.execute("UPDATE sitio_cf SET ultimo_error = ? WHERE sitio_id = ?", (str(e)[:500], sid))
        raise Invalido(str(e))
    with conexion() as con:
        con.execute("UPDATE sitio_cf SET url = ?, publicado_en = ?, ultimo_error = '' WHERE sitio_id = ?", (r["url"], ahora(), sid))
    return {**r, **cf_estado(sid)}
