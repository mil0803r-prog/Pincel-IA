"""Herramientas del conector para el constructor de sitios: Claude y ChatGPT escriben el contenido de landings y tiendas."""

from __future__ import annotations

from . import config, db, sitios
from .conector import ESCRITURA, LECTURA, mcp

GUIA_BLOQUES = {
    "aviso": "texto, enlace",
    "hero": "insignia, titular, subtitulo, puntos[{texto}], boton, enlace (#pedido), nota, imagen, alineacion (izquierda|centro)",
    "beneficios": "titulo, items[{icono (emoji), titulo, texto}]",
    "producto": "titulo, calificacion, resenas, descripcion, imagenes[{imagen}], precio, precio_antes, ahorro, puntos[{texto}], paquetes[{etiqueta, precio, destacado}], stock_texto, stock_pct (5-95), boton, enlace, sellos[{icono, texto}]",
    "pasos": "titulo, items[{titulo, texto}]",
    "comparativa": "titulo, etiqueta_nosotros, etiqueta_otros, items[{caracteristica, nosotros bool, otros bool}]",
    "calificaciones": "titulo, promedio, total, barras[{estrellas, pct}]",
    "antes_despues": "titulo, texto, imagen_antes, imagen_despues",
    "oferta": "titulo, descripcion, puntos[{texto}], precio, precio_antes, ahorro, escasez, boton, enlace, imagen",
    "productos": "titulo, items[{nombre, imagen, precio, precio_antes, etiqueta, enlace, boton}]",
    "galeria": "titulo, imagenes[{imagen, texto}]",
    "video": "titulo, url (YouTube o .mp4 por https)",
    "testimonios": "titulo, items[{nombre, lugar, texto, estrellas 1-5, foto}]",
    "cuenta": "texto, minutos, boton, enlace",
    "garantia": "titulo, texto, items[{icono, texto}]",
    "formulario": "titulo, subtitulo, campos{nombre,telefono,correo,ciudad,direccion,notas: true/false}, entrega, ofertas[{etiqueta, precio}], boton, pago, exito",
    "faq": "titulo, items[{pregunta, respuesta}]",
    "texto": "titulo, texto",
    "pie": "texto, enlaces[{texto, url}]",
}


def _vista(s: dict) -> dict:
    return {
        "id": s["id"], "nombre": s["nombre"], "slug": s["slug"], "publicado_en_pincel": s["publicado"],
        "en_la_app": f"{config.URL_PUBLICA}/sitios/{s['id']}",
        "tema": s["contenido"]["tema"], "ajustes": s["contenido"]["ajustes"],
        "bloques": s["contenido"]["bloques"],
    }


@mcp.tool(annotations=LECTURA)
def listar_sitios() -> dict:
    """Lista los sitios (landings y tiendas) del constructor, con sus contactos recibidos."""
    return {"sitios": [
        {"id": s["id"], "nombre": s["nombre"], "slug": s["slug"], "envios": s["envios"], "en_la_app": f"{config.URL_PUBLICA}/sitios/{s['id']}"}
        for s in sitios.listar_sitios()
    ], "plantillas": [p["id"] for p in sitios.lista_plantillas()]}


@mcp.tool(annotations=ESCRITURA)
def crear_sitio(nombre: str, plantilla: str = "landing") -> dict:
    """Crea un sitio desde una plantilla (landing, tienda, captacion o vacia) y devuelve sus bloques para reescribirlos.

    Después usa `actualizar_sitio` o `actualizar_bloque` para poner el copy real del producto. No inventes testimonios,
    precios ni garantías: usa solo lo que el usuario te dio."""
    try:
        return {**_vista(sitios.crear_sitio(nombre, plantilla)), "campos_por_bloque": GUIA_BLOQUES}
    except db.Invalido as e:
        return {"ok": False, "error": str(e)}


@mcp.tool(annotations=LECTURA)
def obtener_sitio(id: str) -> dict:
    """Devuelve el contenido completo de un sitio (tema, ajustes y bloques con sus ids) y los campos de cada tipo de bloque."""
    try:
        return {**_vista(sitios.obtener_sitio(id)), "campos_por_bloque": GUIA_BLOQUES}
    except db.NoEncontrado as e:
        return {"ok": False, "error": str(e)}


@mcp.tool(annotations=ESCRITURA)
def actualizar_bloque(id: str, bloque_id: str, datos: dict) -> dict:
    """Cambia campos de un bloque (solo los que envías; el resto queda igual). Las imágenes van como `/i/archivo.webp`
    (la `ruta` que devuelve `obtener_imagenes`) o como https://. Las listas se envían completas."""
    try:
        s = sitios.obtener_sitio(id)
        c = s["contenido"]
        b = next((x for x in c["bloques"] if x["id"] == bloque_id), None)
        if b is None:
            return {"ok": False, "error": f"No existe el bloque '{bloque_id}'. Ids: {[x['id'] for x in c['bloques']]}"}
        b["datos"] = {**b["datos"], **datos}
        sitios.actualizar_sitio(id, {"contenido": c})
        return {"ok": True, "bloque": sitios.obtener_sitio(id)["contenido"]["bloques"][c["bloques"].index(b)]}
    except (db.Invalido, db.NoEncontrado) as e:
        return {"ok": False, "error": str(e)}


@mcp.tool(annotations=ESCRITURA)
def actualizar_sitio(id: str, tema: dict | None = None, ajustes: dict | None = None, bloques: list[dict] | None = None) -> dict:
    """Actualiza el tema (color, acento, modo claro|oscuro, fuente moderna|elegante|redonda|tecnica, radio), los ajustes
    (titulo_seo, descripcion, whatsapp, pixel_meta, ...) y/o REEMPLAZA la lista completa de bloques
    ([{tipo, datos}], con `id` opcional). Para cambios pequeños usa `actualizar_bloque`."""
    try:
        s = sitios.obtener_sitio(id)
        c = s["contenido"]
        if tema:
            c["tema"] = {**c["tema"], **tema}
        if ajustes:
            c["ajustes"] = {**c["ajustes"], **ajustes}
        if bloques is not None:
            c["bloques"] = bloques
        return _vista(sitios.actualizar_sitio(id, {"contenido": c}))
    except (db.Invalido, db.NoEncontrado) as e:
        return {"ok": False, "error": str(e)}


@mcp.tool(annotations=ESCRITURA)
def publicar_sitio(id: str) -> dict:
    """Publica el sitio en Cloudflare con la cuenta ya conectada en Pincel IA (la clave del panel de pedidos debe estar
    definida en la pestaña Publicar). Devuelve la dirección pública y la del panel de pedidos."""
    try:
        r = sitios.cf_publicar(id)
        return {"ok": True, "url": r["url"], "panel_de_pedidos": r["admin"], "archivos": r["archivos"], "avisos": r["avisos"]}
    except (db.Invalido, db.NoEncontrado) as e:
        return {"ok": False, "error": str(e)}
