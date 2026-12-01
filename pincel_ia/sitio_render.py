"""Convierte el contenido de un sitio (tema + bloques) en una página HTML lista para publicar.

Objetivo: la página más rápida posible. Un solo archivo HTML con el CSS dentro, sin frameworks, sin fuentes externas
y con muy poco JavaScript (cuenta regresiva, formulario y pixeles de medición, que se cargan al final).

Seguridad: todo texto escrito por el usuario se escapa; las direcciones y los colores se validan. No existe un bloque
de HTML libre a propósito, para que un sitio nunca pueda inyectar código.
"""

from __future__ import annotations

import json
import re
from html import escape
from typing import Callable
from urllib.parse import quote

# ---------------------------------------------------------------- utilidades

HEX = re.compile(r"^#[0-9a-fA-F]{6}$")
SOLO_DIGITOS = re.compile(r"\D+")

FUENTES = {
    "moderna": 'system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif',
    "elegante": 'Georgia,"Iowan Old Style","Palatino Linotype",Palatino,"Times New Roman",serif',
    "redonda": 'ui-rounded,"SF Pro Rounded","Hiragino Maru Gothic ProN",Quicksand,system-ui,sans-serif',
    "tecnica": 'ui-monospace,"SF Mono",Menlo,Consolas,"Liberation Mono",monospace',
}

PALETAS = {
    "claro": {"fondo": "#ffffff", "texto": "#111827", "sup": "#f5f6fa", "borde": "#e5e7eb", "suave": "#5b6472"},
    "oscuro": {"fondo": "#0b0d12", "texto": "#f3f4f6", "sup": "#141821", "borde": "#262d3d", "suave": "#a3acbd"},
}

TEMA_BASE = {"color": "#6d28d9", "acento": "#f59e0b", "modo": "claro", "fuente": "moderna", "radio": 14}


def e(valor) -> str:
    return escape(str(valor if valor is not None else ""), quote=True)


def color(valor, defecto: str) -> str:
    return valor if isinstance(valor, str) and HEX.match(valor) else defecto


def contraste(hexcolor: str) -> str:
    """Blanco o casi negro, el que mejor se lee sobre ese color."""
    r, g, b = (int(hexcolor[i : i + 2], 16) for i in (1, 3, 5))
    luz = (0.299 * r + 0.587 * g + 0.114 * b) / 255
    return "#111827" if luz > 0.62 else "#ffffff"


def url_ok(valor) -> str:
    """Solo direcciones seguras: https, http, tel, mailto, #ancla o ruta del propio sitio."""
    v = str(valor or "").strip()
    if not v or len(v) > 2000 or re.search(r"[\x00-\x1f\s]", v):
        return ""
    if v.startswith(("#", "/")) and not v.startswith("//"):
        return v
    if re.match(r"^(https?://|tel:|mailto:)", v, re.I):
        return v
    return ""


def texto_html(valor, max_largo: int = 6000) -> str:
    """Texto sencillo a HTML: párrafos por línea en blanco y listas con '- '. Siempre escapado."""
    s = str(valor or "").replace("\r\n", "\n").strip()[:max_largo]
    if not s:
        return ""
    salida = []
    for bloque in re.split(r"\n\s*\n", s):
        lineas = [l for l in bloque.split("\n") if l.strip()]
        if lineas and all(l.lstrip().startswith(("- ", "• ", "* ")) for l in lineas):
            salida.append("<ul>" + "".join(f"<li>{e(l.lstrip()[2:].strip())}</li>" for l in lineas) + "</ul>")
        else:
            salida.append("<p>" + "<br>".join(e(l.strip()) for l in lineas) + "</p>")
    return "".join(salida)


def lista(valor) -> list[dict]:
    return [x for x in (valor if isinstance(valor, list) else []) if isinstance(x, dict)][:60]


def wa_enlace(numero, mensaje: str = "") -> str:
    n = SOLO_DIGITOS.sub("", str(numero or ""))
    if not (7 <= len(n) <= 15):
        return ""
    return f"https://wa.me/{n}" + (f"?text={quote(mensaje)}" if mensaje else "")


def slug_de(texto: str) -> str:
    import unicodedata

    s = unicodedata.normalize("NFKD", str(texto)).encode("ascii", "ignore").decode()
    s = re.sub(r"[^a-zA-Z0-9]+", "-", s).strip("-").lower()
    return s[:40] or "sitio"


# ---------------------------------------------------------------- imágenes

Resolver = Callable[[str], dict]


def _pasar(url: str) -> dict:
    return {"src": url}


def imagen_ok(valor) -> str:
    v = str(valor or "").strip()
    if not v or len(v) > 2000 or re.search(r"[\x00-\x1f\s]", v):
        return ""
    if re.match(r"^(https://|/i/|/img/)", v):
        return v
    return ""


class Ctx:
    """Datos compartidos mientras se arma la página."""

    def __init__(self, contenido: dict, nombre: str, modo: str, accion: str, resolver: Resolver | None, base: str):
        self.tema = {**TEMA_BASE, **(contenido.get("tema") or {})}
        self.aj = contenido.get("ajustes") or {}
        self.bloques = [b for b in (contenido.get("bloques") or []) if isinstance(b, dict)][:80]
        self.nombre = nombre
        self.modo = modo  # "vista" (editor: no envía), "publica" (Pincel) o "cloudflare"
        self.accion = accion
        self.resolver = resolver or _pasar
        self.base = base
        self.primera_imagen: dict | None = None
        self.usa_cuenta = False
        self.usa_form = False
        self.carrito = bool(self.aj.get("carrito")) and any(b.get("tipo") == "productos" for b in self.bloques)
        self.turnstile = bool(re.match(r"^[0-9a-zA-Z_\-]{8,60}$", str(self.aj.get("turnstile_sitekey", ""))))

    def img(self, valor, alt: str = "", sizes: str = "100vw", prioridad: bool = False, clase: str = "") -> str:
        v = imagen_ok(valor)
        if not v:
            return ""
        info = self.resolver(v)
        if not info.get("src"):
            return ""  # imagen que ya no existe: mejor sin ella que con un cuadro roto
        if prioridad and self.primera_imagen is None:
            self.primera_imagen = {**info, "sizes": sizes}
        atr = [f'src="{e(info["src"])}"', f'alt="{e(alt)}"']
        if info.get("srcset"):
            atr += [f'srcset="{e(info["srcset"])}"', f'sizes="{e(sizes)}"']
        if info.get("w") and info.get("h"):
            atr += [f'width="{int(info["w"])}"', f'height="{int(info["h"])}"']
        if prioridad:
            atr += ['fetchpriority="high"', 'decoding="async"']
        else:
            atr += ['loading="lazy"', 'decoding="async"']
        if clase:
            atr.append(f'class="{e(clase)}"')
        return "<img " + " ".join(atr) + ">"


# ---------------------------------------------------------------- bloques

def _boton(c: Ctx, texto, enlace, clase: str = "") -> str:
    texto = str(texto or "").strip()
    if not texto:
        return ""
    href = url_ok(enlace) or "#pedido"
    return f'<a class="btn {clase}" href="{e(href)}">{e(texto)}</a>'


def b_aviso(c: Ctx, d: dict, i: int) -> str:
    if not str(d.get("texto", "")).strip():
        return ""
    href = url_ok(d.get("enlace"))
    t = e(d.get("texto"))
    interior = '<a href="' + e(href) + '">' + t + "</a>" if href else t
    return '<div class="aviso">' + interior + "</div>"


def b_hero(c: Ctx, d: dict, i: int) -> str:
    centro = d.get("alineacion", "izquierda") == "centro"
    img = c.img(d.get("imagen"), d.get("titular", ""), "(min-width:900px) 520px, 100vw", prioridad=True, clase="hero-img")
    insignia = f'<span class="insignia">{e(d.get("insignia"))}</span>' if str(d.get("insignia", "")).strip() else ""
    sub = f'<p class="sub">{e(d.get("subtitulo"))}</p>' if str(d.get("subtitulo", "")).strip() else ""
    puntos = "".join(f"<li>{e(p.get('texto'))}</li>" for p in lista(d.get("puntos")) if str(p.get("texto", "")).strip())
    puntos = f'<ul class="checks">{puntos}</ul>' if puntos else ""
    boton = _boton(c, d.get("boton"), d.get("enlace"))
    nota = f'<p class="nota">{e(d.get("nota"))}</p>' if str(d.get("nota", "")).strip() else ""
    cls = "hero" + (" centro" if centro or not img else "")
    figura = '<div class="hero-fig">' + img + "</div>" if img else ""
    return (
        f'<section class="{cls}"><div class="c hero-grid"><div class="hero-txt">{insignia}<h1>{e(d.get("titular"))}</h1>{sub}'
        f'{puntos}<div class="acciones">{boton}</div>{nota}</div>{figura}</div></section>'
    )


def b_beneficios(c: Ctx, d: dict, i: int) -> str:
    items = "".join(
        f'<li class="card"><span class="ico" aria-hidden="true">{e(x.get("icono"))}</span><h3>{e(x.get("titulo"))}</h3><p>{e(x.get("texto"))}</p></li>'
        for x in lista(d.get("items"))
    )
    if not items:
        return ""
    return f'<section><div class="c"><h2 class="tc">{e(d.get("titulo"))}</h2><ul class="grid g3">{items}</ul></div></section>'


def b_oferta(c: Ctx, d: dict, i: int) -> str:
    img = c.img(d.get("imagen"), d.get("titulo", ""), "(min-width:900px) 520px, 100vw", clase="oferta-img")
    puntos = "".join(f"<li>{e(p.get('texto'))}</li>" for p in lista(d.get("puntos")) if str(p.get("texto", "")).strip())
    puntos = f'<ul class="checks">{puntos}</ul>' if puntos else ""
    antes = f'<s class="antes">{e(d.get("precio_antes"))}</s>' if str(d.get("precio_antes", "")).strip() else ""
    precio = f'<div class="precio-fila"><b class="precio">{e(d.get("precio"))}</b>{antes}</div>' if str(d.get("precio", "")).strip() else ""
    ahorro = f'<span class="ahorro">{e(d.get("ahorro"))}</span>' if str(d.get("ahorro", "")).strip() else ""
    escasez = f'<p class="escasez">🔥 {e(d.get("escasez"))}</p>' if str(d.get("escasez", "")).strip() else ""
    desc = texto_html(d.get("descripcion"))
    figura = '<div class="oferta-fig">' + img + "</div>" if img else ""
    return (
        f'<section><div class="c oferta">{figura}'
        f'<div class="oferta-txt"><h2>{e(d.get("titulo"))}</h2>{desc}{puntos}{precio}{ahorro}{escasez}'
        f'<div class="acciones">{_boton(c, d.get("boton"), d.get("enlace"))}</div></div></div></section>'
    )


def b_galeria(c: Ctx, d: dict, i: int) -> str:
    fotos = "".join(
        f"<li>{c.img(x.get('imagen'), x.get('texto') or d.get('titulo', ''), '(min-width:700px) 33vw, 80vw')}</li>"
        for x in lista(d.get("imagenes"))
        if imagen_ok(x.get("imagen"))
    )
    if not fotos:
        return ""
    titulo = f'<h2 class="tc">{e(d.get("titulo"))}</h2>' if str(d.get("titulo", "")).strip() else ""
    return f'<section><div class="c">{titulo}<ul class="galeria">{fotos}</ul></div></section>'


def b_testimonios(c: Ctx, d: dict, i: int) -> str:
    tarjetas = []
    for x in lista(d.get("items")):
        try:
            n = max(0, min(5, int(x.get("estrellas", 5))))
        except (TypeError, ValueError):
            n = 5
        estrellas = f'<span class="est" role="img" aria-label="{n} de 5 estrellas">{"★" * n}{"☆" * (5 - n)}</span>'
        foto = c.img(x.get("foto"), x.get("nombre", ""), "56px", clase="avatar")
        lugar = f"<small>{e(x.get('lugar'))}</small>" if str(x.get("lugar", "")).strip() else ""
        tarjetas.append(
            f'<li class="card">{estrellas}<blockquote>{e(x.get("texto"))}</blockquote>'
            f'<div class="quien">{foto}<div><b>{e(x.get("nombre"))}</b>{lugar}</div></div></li>'
        )
    if not tarjetas:
        return ""
    return f'<section><div class="c"><h2 class="tc">{e(d.get("titulo"))}</h2><ul class="grid g3">{"".join(tarjetas)}</ul></div></section>'


def b_faq(c: Ctx, d: dict, i: int) -> str:
    items = "".join(
        f'<details><summary>{e(x.get("pregunta"))}</summary><div class="resp">{texto_html(x.get("respuesta"))}</div></details>'
        for x in lista(d.get("items"))
        if str(x.get("pregunta", "")).strip()
    )
    if not items:
        return ""
    return f'<section><div class="c estrecho"><h2 class="tc">{e(d.get("titulo"))}</h2>{items}</div></section>'


def b_cuenta(c: Ctx, d: dict, i: int) -> str:
    c.usa_cuenta = True
    try:
        minutos = max(1, min(1440, int(d.get("minutos", 15))))
    except (TypeError, ValueError):
        minutos = 15
    return (
        f'<section class="cuenta"><div class="c tc"><p class="cuenta-t">{e(d.get("texto"))}</p>'
        f'<div class="reloj" data-min="{minutos}" aria-live="off"><span data-h>00</span>:<span data-m>00</span>:<span data-s>00</span></div>'
        f'<div class="acciones">{_boton(c, d.get("boton"), d.get("enlace"), "claro")}</div></div></section>'
    )


def b_garantia(c: Ctx, d: dict, i: int) -> str:
    items = "".join(
        f'<li><span class="ico" aria-hidden="true">{e(x.get("icono"))}</span><span>{e(x.get("texto"))}</span></li>'
        for x in lista(d.get("items"))
        if str(x.get("texto", "")).strip()
    )
    texto = '<div class="tc sub">' + texto_html(d.get("texto")) + "</div>" if str(d.get("texto", "")).strip() else ""
    sellos = '<ul class="sellos">' + items + "</ul>" if items else ""
    return (
        f'<section><div class="c estrecho"><div class="garantia"><h2 class="tc">{e(d.get("titulo"))}</h2>{texto}'
        f'{sellos}</div></div></section>'
    )


CAMPOS_FORM = [
    ("nombre", "Nombre completo", "text", "name", "Tu nombre"),
    ("telefono", "WhatsApp / celular", "tel", "tel", "Ej. 300 123 4567"),
    ("correo", "Correo electrónico", "email", "email", "tucorreo@email.com"),
    ("ciudad", "Ciudad", "text", "address-level2", "Ej. Medellín"),
    ("direccion", "Dirección de entrega", "text", "street-address", "Calle, número, barrio"),
    ("notas", "Comentarios (opcional)", "textarea", "off", "¿Algo que debamos saber?"),
]



def pago_html(c: Ctx) -> str:
    """Selector de método de pago. Sin pago anticipado activado no se muestra nada: todo sigue siendo contra entrega."""
    contra = c.aj.get("pago_contra_entrega", True) is not False
    anticipado = bool(c.aj.get("pago_anticipado"))
    if anticipado and not contra:
        return '<input type="hidden" name="metodo" value="anticipado">'
    if not anticipado:
        return ""
    return (
        '<fieldset class="ofertas"><legend>Método de pago</legend>'
        '<label class="op"><input type="radio" name="metodo" value="contra_entrega" checked>'
        "<span><b>Pago contra entrega</b><em>Pagas al recibir</em></span></label>"
        '<label class="op"><input type="radio" name="metodo" value="anticipado">'
        "<span><b>Pago anticipado</b><em>Pagas ahora</em></span></label></fieldset>"
    )


def b_formulario(c: Ctx, d: dict, i: int) -> str:
    c.usa_form = True
    campos = d.get("campos") if isinstance(d.get("campos"), dict) else {"nombre": True, "telefono": True, "ciudad": True, "direccion": True}
    ofertas = [o for o in lista(d.get("ofertas")) if str(o.get("etiqueta", "")).strip()]
    html_ofertas = ""
    if ofertas:
        radios = []
        for k, o in enumerate(ofertas):
            precio_o = '<em>' + e(o.get("precio")) + "</em>" if str(o.get("precio", "")).strip() else ""
            marcado = " checked" if k == 0 else ""
            radios.append(
                '<label class="op"><input type="radio" name="oferta" value="' + e(o.get("etiqueta")) + '"' + marcado + " required>"
                "<span><b>" + e(o.get("etiqueta")) + "</b>" + precio_o + "</span></label>"
            )
        html_ofertas = '<fieldset class="ofertas"><legend>Elige tu oferta</legend>' + "".join(radios) + "</fieldset>"
    filas = []
    for clave, etiqueta, tipo, auto, ph in CAMPOS_FORM:
        if not campos.get(clave):
            continue
        req = " required" if clave in ("nombre", "telefono") or (clave in ("ciudad", "direccion") and d.get("entrega", True)) else ""
        if tipo == "textarea":
            ctl = f'<textarea name="{clave}" rows="3" maxlength="500" placeholder="{e(ph)}"></textarea>'
        else:
            extra = ' inputmode="tel" pattern="[0-9+\\-\\s()]{7,20}"' if tipo == "tel" else ""
            ctl = f'<input name="{clave}" type="{tipo}" autocomplete="{auto}" maxlength="120" placeholder="{e(ph)}"{extra}{req}>'
        filas.append(f'<label class="campo"><span>{e(etiqueta)}</span>{ctl}</label>')
    ts = '<div class="cf-turnstile-box" data-ts></div>' if c.turnstile else ""
    pago = f'<p class="pago">🔒 {e(d.get("pago"))}</p>' if str(d.get("pago", "")).strip() else ""
    exito = e(d.get("exito") or "¡Listo! Recibimos tu pedido y te contactaremos muy pronto.")
    sub = f'<p class="sub tc">{e(d.get("subtitulo"))}</p>' if str(d.get("subtitulo", "")).strip() else ""
    return (
        f'<section id="pedido" class="pedido"><div class="c estrecho"><div class="form-caja">'
        f'<h2 class="tc">{e(d.get("titulo"))}</h2>{sub}'
        f'<form data-f action="{e(c.accion)}" method="post" data-exito="{exito}"{" data-vista" if c.modo == "vista" else ""} novalidate>'
        f'{html_ofertas}{pago_html(c)}{"".join(filas)}'
        f'<input class="trampa" name="_web" tabindex="-1" autocomplete="off" aria-hidden="true">{ts}'
        f'<button class="btn grande" type="submit">{e(d.get("boton") or "Enviar")}</button>'
        f'<p class="msg" role="status" aria-live="polite"></p>{pago}</form></div></div></section>'
    )


def b_productos(c: Ctx, d: dict, i: int) -> str:
    tarjetas = []
    wa = c.aj.get("whatsapp")
    for x in lista(d.get("items")):
        if not str(x.get("nombre", "")).strip():
            continue
        img = c.img(x.get("imagen"), x.get("nombre", ""), "(min-width:900px) 25vw, 50vw", clase="prod-img")
        antes = f'<s class="antes">{e(x.get("precio_antes"))}</s>' if str(x.get("precio_antes", "")).strip() else ""
        precio = f'<div class="precio-fila"><b class="precio">{e(x.get("precio"))}</b>{antes}</div>' if str(x.get("precio", "")).strip() else ""
        etiqueta = f'<span class="etiqueta">{e(x.get("etiqueta"))}</span>' if str(x.get("etiqueta", "")).strip() else ""
        href = url_ok(x.get("enlace")) or wa_enlace(wa, f"Hola, quiero pedir: {x.get('nombre')}") or "#pedido"
        boton = e(x.get("boton") or "Pedir ahora")
        if c.carrito:
            accion = (
                f'<button class="btn bloque" type="button" data-add data-n="{e(x.get("nombre"))}" data-p="{e(x.get("precio"))}">'
                "Agregar al carrito</button>"
            )
        else:
            accion = f'<a class="btn bloque" href="{e(href)}"{" target=_blank rel=noopener" if href.startswith("http") else ""}>{boton}</a>'
        tarjetas.append(
            f'<li class="prod">{etiqueta}<div class="prod-fig">{img}</div><h3>{e(x.get("nombre"))}</h3>{precio}{accion}</li>'
        )
    if not tarjetas:
        return ""
    titulo = f'<h2 class="tc">{e(d.get("titulo"))}</h2>' if str(d.get("titulo", "")).strip() else ""
    return f'<section id="productos"><div class="c">{titulo}<ul class="grid g4">{"".join(tarjetas)}</ul></div></section>'


def b_texto(c: Ctx, d: dict, i: int) -> str:
    titulo = f"<h2>{e(d.get('titulo'))}</h2>" if str(d.get("titulo", "")).strip() else ""
    return f'<section><div class="c estrecho texto">{titulo}{texto_html(d.get("texto"))}</div></section>'


def _youtube_id(url: str) -> str:
    m = re.match(r"^https?://(?:www\.|m\.)?(?:youtube\.com/(?:watch\?(?:.*&)?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})", url)
    return m.group(1) if m else ""


def b_video(c: Ctx, d: dict, i: int) -> str:
    url = url_ok(d.get("url"))
    titulo = f'<h2 class="tc">{e(d.get("titulo"))}</h2>' if str(d.get("titulo", "")).strip() else ""
    yt = _youtube_id(url)
    if yt:
        # solo se carga YouTube cuando la persona toca el video: la página no paga el costo antes
        cuerpo = (
            f'<button class="video" type="button" data-yt="{yt}" aria-label="Reproducir video" '
            f'style="background-image:url(https://i.ytimg.com/vi/{yt}/hqdefault.jpg)"><span class="play">▶</span></button>'
        )
    elif re.search(r"\.(mp4|webm)(\?|$)", url, re.I) and url.startswith("https://"):
        cuerpo = f'<video class="video" src="{e(url)}" controls playsinline preload="none"></video>'
    else:
        return ""
    return f'<section><div class="c estrecho">{titulo}{cuerpo}</div></section>'


def b_pie(c: Ctx, d: dict, i: int) -> str:
    enlaces = "".join(
        f'<a href="{e(url_ok(x.get("url")))}">{e(x.get("texto"))}</a>'
        for x in lista(d.get("enlaces"))
        if url_ok(x.get("url")) and str(x.get("texto", "")).strip()
    )
    return (
        f'<footer class="pie"><div class="c tc"><p>{e(d.get("texto") or c.nombre)}</p>'
        f'{f"<nav>{enlaces}</nav>" if enlaces else ""}</div></footer>'
    )



def estrellas_html(prom) -> str:
    try:
        v = max(0.0, min(5.0, float(str(prom).replace(",", "."))))
    except (TypeError, ValueError):
        v = 5.0
    n = int(round(v))
    return f'<span class="est" role="img" aria-label="{e(format(v, "g"))} de 5 estrellas">{"★" * n}{"☆" * (5 - n)}</span>'


def b_producto(c: Ctx, d: dict, i: int) -> str:
    """Página de producto: galería con miniaturas, calificación, precio, paquetes, stock y botón de compra."""
    imgs = [x.get("imagen") for x in lista(d.get("imagenes")) if imagen_ok(x.get("imagen"))]
    sizes = "(min-width:900px) 560px, 100vw"
    principal = c.img(imgs[0], d.get("titulo", ""), sizes, prioridad=True, clase="pg-main") if imgs else ""
    miniaturas = ""
    if len(imgs) > 1:
        botones = []
        for k, u in enumerate(imgs):
            info = c.resolver(u)
            if not info.get("src"):
                continue
            clase_th = "pg-th on" if k == 0 else "pg-th"
            botones.append(
                f'<button type="button" class="{clase_th}" data-s="{e(info["src"])}" data-ss="{e(info.get("srcset", ""))}" '
                f'aria-label="Ver foto {k + 1}">{c.img(u, "", "72px")}</button>'
            )
        miniaturas = '<div class="pg-ths">' + "".join(botones) + "</div>"
    figura = '<div class="pg-fig">' + (principal or '<div class="pg-vacio"></div>') + miniaturas + "</div>"

    cal = str(d.get("calificacion", "")).strip()
    nres = str(d.get("resenas", "")).strip()
    rating = ""
    if cal:
        extra = f" · {e(nres)} reseñas" if nres else ""
        rating = f'<div class="pg-rating">{estrellas_html(cal)} <span>{e(cal)}{extra}</span></div>'
    antes = f'<s class="antes">{e(d.get("precio_antes"))}</s>' if str(d.get("precio_antes", "")).strip() else ""
    precio = f'<div class="precio-fila"><b class="precio">{e(d.get("precio"))}</b>{antes}</div>' if str(d.get("precio", "")).strip() else ""
    ahorro = f'<span class="ahorro">{e(d.get("ahorro"))}</span>' if str(d.get("ahorro", "")).strip() else ""
    puntos = "".join(f"<li>{e(p.get('texto'))}</li>" for p in lista(d.get("puntos")) if str(p.get("texto", "")).strip())
    puntos = f'<ul class="checks">{puntos}</ul>' if puntos else ""
    paquetes = [p for p in lista(d.get("paquetes")) if str(p.get("etiqueta", "")).strip()]
    html_paq = ""
    if paquetes:
        filas = []
        for k, p in enumerate(paquetes):
            marca = f'<i class="tag">{e(p.get("destacado"))}</i>' if str(p.get("destacado", "")).strip() else ""
            precio_p = "<em>" + e(p.get("precio")) + "</em>" if str(p.get("precio", "")).strip() else ""
            marcado = " checked" if k == 0 else ""
            filas.append(
                '<label class="op"><input type="radio" name="paquete" value="' + e(p.get("etiqueta")) + '"' + marcado + ">"
                "<span><b>" + e(p.get("etiqueta")) + marca + "</b>" + precio_p + "</span></label>"
            )
        html_paq = '<fieldset class="ofertas"><legend>Elige tu paquete</legend>' + "".join(filas) + "</fieldset>"
    stock = ""
    if str(d.get("stock_texto", "")).strip():
        try:
            pct = max(5, min(95, int(float(d.get("stock_pct", 30)))))
        except (TypeError, ValueError):
            pct = 30
        stock = f'<div class="stock"><p>🔥 {e(d.get("stock_texto"))}</p><div class="stock-barra"><span style="width:{pct}%"></span></div></div>'
    sellos = "".join(
        f'<li><span aria-hidden="true">{e(x.get("icono"))}</span>{e(x.get("texto"))}</li>'
        for x in lista(d.get("sellos"))
        if str(x.get("texto", "")).strip()
    )
    sellos = f'<ul class="pg-sellos">{sellos}</ul>' if sellos else ""
    boton = _boton(c, d.get("boton") or "Comprar ahora", d.get("enlace"), "grande")
    desc = texto_html(d.get("descripcion"))
    info = (
        f'<div class="pg-info">{rating}<h1 class="pg-t">{e(d.get("titulo"))}</h1>{precio}{ahorro}'
        f'{desc}{puntos}{html_paq}{stock}<div class="acciones">{boton}</div>{sellos}</div>'
    )
    return f'<section class="pg"><div class="c pg-grid">{figura}{info}</div></section>'


def b_pasos(c: Ctx, d: dict, i: int) -> str:
    items = "".join(
        f'<li><span class="n">{k}</span><div><h3>{e(x.get("titulo"))}</h3><p>{e(x.get("texto"))}</p></div></li>'
        for k, x in enumerate((x for x in lista(d.get("items")) if str(x.get("titulo", "")).strip()), 1)
    )
    if not items:
        return ""
    return f'<section><div class="c estrecho"><h2 class="tc">{e(d.get("titulo"))}</h2><ol class="pasos">{items}</ol></div></section>'


def _celda(valor: bool, nuestra: bool) -> str:
    clase = ' class="yo"' if nuestra else ""
    if valor:
        return f'<td{clase}><span class="si" aria-label="Sí">✓</span></td>'
    return f'<td{clase}><span class="no" aria-label="No">✕</span></td>'


def b_comparativa(c: Ctx, d: dict, i: int) -> str:
    filas = []
    for x in lista(d.get("items")):
        if not str(x.get("caracteristica", "")).strip():
            continue
        filas.append(
            f'<tr><th scope="row">{e(x.get("caracteristica"))}</th>'
            f'{_celda(x.get("nosotros", True) is not False, True)}{_celda(x.get("otros") is True, False)}</tr>'
        )
    if not filas:
        return ""
    return (
        f'<section><div class="c estrecho"><h2 class="tc">{e(d.get("titulo"))}</h2><div class="tabla"><table class="comp">'
        f'<thead><tr><th></th><th class="yo">{e(d.get("etiqueta_nosotros") or "Nosotros")}</th><th>{e(d.get("etiqueta_otros") or "Otros")}</th></tr></thead>'
        f'<tbody>{"".join(filas)}</tbody></table></div></div></section>'
    )


def b_calificaciones(c: Ctx, d: dict, i: int) -> str:
    barras = []
    for x in lista(d.get("barras")):
        try:
            est, pct = int(x.get("estrellas")), max(0, min(100, int(float(x.get("pct", 0)))))
        except (TypeError, ValueError):
            continue
        barras.append(f'<div class="barra"><span>{est} ★</span><i><b style="width:{pct}%"></b></i><span>{pct}%</span></div>')
    prom = e(d.get("promedio") or "4.8")
    total = f'<span>{e(d.get("total"))} reseñas</span>' if str(d.get("total", "")).strip() else ""
    titulo = f'<h2 class="tc">{e(d.get("titulo"))}</h2>' if str(d.get("titulo", "")).strip() else ""
    return (
        f'<section><div class="c estrecho">{titulo}<div class="cal"><div class="cal-num"><b>{prom}</b>{estrellas_html(d.get("promedio") or 4.8)}{total}</div>'
        f'<div class="cal-barras">{"".join(barras)}</div></div></div></section>'
    )


def b_antes_despues(c: Ctx, d: dict, i: int) -> str:
    a = c.img(d.get("imagen_antes"), "Antes", "(min-width:700px) 380px, 50vw")
    p = c.img(d.get("imagen_despues"), "Después", "(min-width:700px) 380px, 50vw")
    if not a and not p:
        return ""
    texto = f'<div class="tc sub">{texto_html(d.get("texto"))}</div>' if str(d.get("texto", "")).strip() else ""
    return (
        f'<section><div class="c estrecho"><h2 class="tc">{e(d.get("titulo"))}</h2>{texto}'
        f'<div class="ad"><figure><figcaption>Antes</figcaption>{a}</figure><figure><figcaption class="des">Después</figcaption>{p}</figure></div></div></section>'
    )

BLOQUES: dict[str, Callable[[Ctx, dict, int], str]] = {
    "aviso": b_aviso, "hero": b_hero, "beneficios": b_beneficios, "oferta": b_oferta, "galeria": b_galeria,
    "testimonios": b_testimonios, "faq": b_faq, "cuenta": b_cuenta, "garantia": b_garantia,
    "formulario": b_formulario, "productos": b_productos,
    "producto": b_producto, "pasos": b_pasos, "comparativa": b_comparativa, "calificaciones": b_calificaciones, "antes_despues": b_antes_despues, "texto": b_texto, "video": b_video, "pie": b_pie,
}


def html_carrito(c: Ctx) -> str:
    ts = '<div class="cf-turnstile-box" data-ts></div>' if c.turnstile else ""
    exito = e(c.aj.get("carrito_exito") or "¡Gracias! Recibimos tu pedido y te contactaremos para confirmarlo.")
    campos = "".join(
        f'<label class="campo"><span>{e(etq)}</span><input name="{k}" type="{tp}" autocomplete="{au}" maxlength="120" required{extra}></label>'
        for k, etq, tp, au, extra in (
            ("nombre", "Nombre completo", "text", "name", ""),
            ("telefono", "WhatsApp / celular", "tel", "tel", ' inputmode="tel" pattern="[0-9+\\-\\s()]{7,20}"'),
            ("ciudad", "Ciudad", "text", "address-level2", ""),
            ("direccion", "Dirección de entrega", "text", "street-address", ""),
        )
    )
    return (
        '<button class="cart-fab" type="button" data-cart-open aria-label="Ver carrito">🛒<span data-cart-n>0</span></button>'
        '<div class="cart" hidden role="dialog" aria-modal="true" aria-label="Carrito"><div class="cart-panel">'
        '<div class="cart-cab"><b>Tu pedido</b><button type="button" data-cart-close aria-label="Cerrar">✕</button></div>'
        '<ul class="cart-items"></ul><p class="cart-vacio">Tu carrito está vacío.</p>'
        '<p class="cart-total">Total: <b data-cart-total>$ 0</b></p>'
        f'<form data-f data-cart action="{e(c.accion)}" method="post" data-exito="{exito}"{" data-vista" if c.modo == "vista" else ""} novalidate>'
        f'{campos}{pago_html(c)}<input type="hidden" name="pedido"><input type="hidden" name="total">'
        f'<input class="trampa" name="_web" tabindex="-1" autocomplete="off" aria-hidden="true">{ts}'
        '<button class="btn grande" type="submit">Confirmar pedido</button>'
        '<p class="msg" role="status" aria-live="polite"></p>'
        f'<p class="pago">🔒 {e(c.aj.get("carrito_pago") or "Pago contra entrega: pagas cuando recibes.")}</p></form>'
        '</div></div>'
    )

# ---------------------------------------------------------------- estilos y scripts

CSS = """
*,*::before,*::after{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;font:16px/1.6 var(--fuente);color:var(--texto);background:var(--fondo);-webkit-font-smoothing:antialiased;text-rendering:optimizeLegibility}
img,video{max-width:100%;height:auto;display:block}
a{color:inherit}
h1,h2,h3{line-height:1.12;margin:0 0 .5em;letter-spacing:-.02em;text-wrap:balance}
h1{font-size:clamp(2.05rem,6.4vw,3.7rem);font-weight:800}
h2{font-size:clamp(1.6rem,4.2vw,2.5rem);font-weight:800}
h3{font-size:1.15rem;font-weight:700}
p{margin:0 0 1em}
.c{width:min(1140px,100% - 32px);margin-inline:auto}
.estrecho{width:min(760px,100% - 32px)}
.tc{text-align:center}
section{padding:clamp(44px,7.5vw,88px) 0}
main>section:nth-of-type(even):not(.hero):not(.cuenta):not(.pedido){background:var(--sup)}
.sub{color:var(--suave);font-size:1.15rem;max-width:60ch}
.tc.sub,.centro .sub{margin-inline:auto}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:.5em;padding:.95em 1.7em;border-radius:var(--radio);background:var(--color);color:var(--sobre);font:inherit;font-weight:700;text-decoration:none;border:0;cursor:pointer;box-shadow:0 10px 26px -10px var(--color);transition:transform .15s,filter .15s;text-align:center;-webkit-tap-highlight-color:transparent}
.btn:hover{transform:translateY(-2px);filter:brightness(1.06)}
.btn:active{transform:none}
.btn.grande{width:100%;font-size:1.1rem;padding:1.05em 1.4em;background:var(--acento);color:var(--sobre-acento);box-shadow:0 10px 26px -10px var(--acento)}
.btn.bloque{width:100%}
.btn.claro{background:#fff;color:#111827;box-shadow:none}
.btn:focus-visible,summary:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid var(--acento);outline-offset:2px}
.acciones{margin-top:1.4em}
.aviso{background:var(--color);color:var(--sobre);text-align:center;font-weight:600;font-size:.92rem;padding:.6em 1em}
.aviso a{text-decoration:underline}
.hero{padding-top:clamp(28px,5vw,64px);background:linear-gradient(180deg,color-mix(in srgb,var(--color) 9%,var(--fondo)),var(--fondo))}
.hero-grid{display:grid;gap:clamp(24px,5vw,56px);align-items:center}
@media(min-width:900px){.hero-grid{grid-template-columns:1.05fr .95fr}.hero.centro .hero-grid{grid-template-columns:1fr}}
.hero.centro .hero-txt{text-align:center;margin-inline:auto;max-width:820px}
.hero.centro .checks{display:inline-block;text-align:left}
.hero-fig img{width:100%;border-radius:calc(var(--radio) + 6px);box-shadow:0 30px 60px -24px rgba(0,0,0,.35)}
.insignia{display:inline-block;background:color-mix(in srgb,var(--acento) 18%,transparent);color:var(--texto);border:1px solid color-mix(in srgb,var(--acento) 55%,transparent);font-weight:700;font-size:.82rem;padding:.3em .85em;border-radius:999px;margin-bottom:1.1em}
.nota{font-size:.88rem;color:var(--suave);margin-top:.9em}
.checks{list-style:none;padding:0;margin:1.1em 0 0}
.checks li{position:relative;padding-left:1.9em;margin:.5em 0}
.checks li::before{content:"✓";position:absolute;left:0;top:.1em;width:1.35em;height:1.35em;border-radius:50%;background:var(--color);color:var(--sobre);font-size:.8em;font-weight:800;display:grid;place-items:center}
.grid{list-style:none;padding:0;margin:2rem 0 0;display:grid;gap:18px}
.g3{grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr))}
.g4{grid-template-columns:repeat(2,1fr)}
@media(min-width:900px){.g4{grid-template-columns:repeat(4,1fr)}}
.card{background:var(--fondo);border:1px solid var(--borde);border-radius:calc(var(--radio) + 2px);padding:24px}
main>section:nth-of-type(even) .card{background:var(--fondo)}
.card .ico{font-size:2rem;display:block;margin-bottom:.4em}
.card p{color:var(--suave);margin:0}
.oferta{display:grid;gap:clamp(24px,5vw,56px);align-items:center}
@media(min-width:900px){.oferta{grid-template-columns:1fr 1fr}}
.oferta-img{width:100%;border-radius:calc(var(--radio) + 6px)}
.precio-fila{display:flex;align-items:baseline;gap:.7em;flex-wrap:wrap;margin:.8em 0 .2em}
.precio{font-size:clamp(2rem,6vw,2.9rem);font-weight:900;color:var(--color);letter-spacing:-.03em}
.antes{color:var(--suave);font-size:1.2rem}
.ahorro{display:inline-block;background:var(--acento);color:var(--sobre-acento);font-weight:800;font-size:.85rem;padding:.3em .8em;border-radius:999px}
.escasez{color:#dc2626;font-weight:700;margin:.9em 0 0}
.galeria{list-style:none;padding:0;margin:1.6rem 0 0;display:flex;gap:14px;overflow-x:auto;scroll-snap-type:x mandatory;padding-bottom:10px;-webkit-overflow-scrolling:touch}
.galeria li{flex:0 0 min(80%,340px);scroll-snap-align:center}
.galeria img{width:100%;border-radius:var(--radio);aspect-ratio:1/1;object-fit:cover}
.est{color:#f59e0b;letter-spacing:2px;font-size:1.05rem}
blockquote{margin:.6em 0 1.1em;font-size:1.02rem}
.quien{display:flex;align-items:center;gap:12px}
.quien small{display:block;color:var(--suave)}
.avatar{width:48px;height:48px;border-radius:50%;object-fit:cover}
details{border:1px solid var(--borde);border-radius:var(--radio);background:var(--fondo);margin:12px 0;overflow:hidden}
summary{cursor:pointer;padding:18px 20px;font-weight:700;list-style:none;display:flex;justify-content:space-between;gap:12px}
summary::-webkit-details-marker{display:none}
summary::after{content:"+";font-size:1.4rem;line-height:1;color:var(--color);transition:transform .2s}
details[open] summary::after{transform:rotate(45deg)}
.resp{padding:0 20px 18px;color:var(--suave)}
.cuenta{background:linear-gradient(135deg,var(--color),color-mix(in srgb,var(--color) 55%,#000));color:var(--sobre)}
.cuenta-t{font-size:1.25rem;font-weight:700;margin-bottom:.4em}
.reloj{font-size:clamp(2.4rem,9vw,4rem);font-weight:900;font-variant-numeric:tabular-nums;letter-spacing:.04em}
.garantia{border:2px dashed color-mix(in srgb,var(--color) 55%,transparent);border-radius:calc(var(--radio) + 6px);padding:clamp(22px,4vw,40px)}
.sellos{list-style:none;padding:0;margin:1.4em 0 0;display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}
.sellos li{display:flex;gap:.7em;align-items:center;font-weight:600}
.sellos .ico{font-size:1.6rem}
.pedido{background:linear-gradient(180deg,var(--fondo),color-mix(in srgb,var(--color) 10%,var(--fondo)))}
.form-caja{background:var(--fondo);border:1px solid var(--borde);border-radius:calc(var(--radio) + 8px);padding:clamp(20px,4vw,38px);box-shadow:0 30px 70px -34px rgba(0,0,0,.4)}
form{display:grid;gap:14px;margin-top:1.4rem;position:relative}
.campo{display:grid;gap:6px;font-weight:600;font-size:.92rem}
input:not([type=radio]),textarea{width:100%;font:inherit;font-size:1rem;padding:.85em 1em;border:1.5px solid var(--borde);border-radius:calc(var(--radio) - 2px);background:var(--fondo);color:var(--texto)}
input:focus,textarea:focus{border-color:var(--color)}
.ofertas{border:0;padding:0;margin:0;display:grid;gap:10px}
.ofertas legend{font-weight:700;margin-bottom:8px}
.op{display:flex;align-items:center;gap:12px;border:1.5px solid var(--borde);border-radius:var(--radio);padding:14px 16px;cursor:pointer}
.op:has(input:checked){border-color:var(--color);background:color-mix(in srgb,var(--color) 8%,transparent)}
.op input{accent-color:var(--color);width:1.15rem;height:1.15rem}
.op span{display:flex;justify-content:space-between;gap:12px;flex:1;align-items:center}
.op em{font-style:normal;font-weight:800;color:var(--color)}
.trampa{position:absolute!important;left:-9999px!important;width:1px!important;height:1px!important;opacity:0}
.msg{margin:0;min-height:1.4em;text-align:center;font-weight:600;color:#dc2626}
.msg.ok{color:#059669}
.pago{text-align:center;color:var(--suave);font-size:.88rem;margin:0}
.exito{text-align:center;padding:18px 4px}
.exito b{display:block;font-size:1.35rem;margin-bottom:.4em}
.prod{background:var(--fondo);border:1px solid var(--borde);border-radius:calc(var(--radio) + 2px);padding:12px;position:relative;display:flex;flex-direction:column;gap:6px}
.prod h3{font-size:1rem;margin:.4em 0 0}
.prod .precio{font-size:1.25rem}
.prod .btn{margin-top:auto;padding:.75em 1em;font-size:.95rem}
.prod-fig img{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:var(--radio)}
.etiqueta{position:absolute;top:18px;left:18px;z-index:1;background:var(--acento);color:var(--sobre-acento);font-size:.75rem;font-weight:800;padding:.25em .7em;border-radius:999px}
.texto h2{margin-top:0}
.texto ul{padding-left:1.2em}
.video{display:block;width:100%;aspect-ratio:16/9;border:0;border-radius:var(--radio);background:#000 center/cover;position:relative;cursor:pointer}
.play{position:absolute;inset:0;margin:auto;width:76px;height:76px;border-radius:50%;background:rgba(0,0,0,.65);color:#fff;font-size:1.8rem;display:grid;place-items:center}
iframe.video{display:block}
.pg{padding-top:clamp(20px,4vw,48px)}
.pg-grid{display:grid;gap:clamp(20px,4vw,52px);align-items:start}
@media(min-width:900px){.pg-grid{grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr)}.pg-fig{position:sticky;top:20px}}
.pg-main{width:100%;aspect-ratio:1/1;object-fit:cover;border-radius:calc(var(--radio) + 6px);background:var(--sup)}
.pg-vacio{aspect-ratio:1/1;border-radius:calc(var(--radio) + 6px);background:linear-gradient(135deg,var(--sup),var(--borde))}
.pg-ths{display:flex;gap:10px;margin-top:12px;overflow-x:auto;padding-bottom:4px}
.pg-th{flex:0 0 72px;width:72px;height:72px;padding:0;border:2px solid var(--borde);border-radius:var(--radio);overflow:hidden;background:none;cursor:pointer}
.pg-th.on{border-color:var(--color)}
.pg-th img{width:100%;height:100%;object-fit:cover}
.pg-rating{display:flex;align-items:center;gap:10px;margin-bottom:.6em;color:var(--suave);font-size:.92rem}
.pg-t{font-size:clamp(1.7rem,4.5vw,2.5rem);margin-bottom:.3em}
.tag{font-style:normal;font-size:.7rem;font-weight:800;background:var(--acento);color:var(--sobre-acento);padding:.15em .6em;border-radius:999px;margin-left:.6em;vertical-align:middle}
.stock{margin-top:1.2em}.stock p{margin:0 0 .4em;font-weight:700;font-size:.92rem}
.stock-barra{height:9px;border-radius:99px;background:var(--borde);overflow:hidden}
.stock-barra span{display:block;height:100%;border-radius:99px;background:linear-gradient(90deg,#f59e0b,#dc2626)}
.pg-sellos{list-style:none;padding:0;margin:1.2em 0 0;display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;font-size:.86rem;color:var(--suave)}
.pg-sellos li{display:flex;gap:.5em;align-items:center}
.pasos{list-style:none;padding:0;margin:2rem 0 0;display:grid;gap:22px;counter-reset:p}
.pasos li{display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:start}
.pasos .n{width:44px;height:44px;border-radius:50%;background:var(--color);color:var(--sobre);font-weight:800;display:grid;place-items:center;font-size:1.1rem}
.pasos h3{margin:.15em 0 .2em}.pasos p{margin:0;color:var(--suave)}
.tabla{overflow-x:auto;margin-top:1.6rem;border:1px solid var(--borde);border-radius:calc(var(--radio) + 2px);background:var(--fondo)}
.comp{width:100%;border-collapse:collapse}
.comp th,.comp td{padding:14px 10px;text-align:center;border-bottom:1px solid var(--borde);overflow-wrap:anywhere}
.comp thead th{font-size:.85rem}
@media(min-width:640px){.comp th,.comp td{padding:14px 16px}}
.comp tbody th{text-align:left;font-weight:600}
.comp tr:last-child>*{border-bottom:0}
.comp .yo{background:color-mix(in srgb,var(--color) 9%,transparent);font-weight:800}
.si{color:#059669;font-size:1.2rem;font-weight:900}.no{color:#dc2626;font-size:1.1rem}
.cal{display:grid;gap:24px;align-items:center;margin-top:1.6rem}
@media(min-width:640px){.cal{grid-template-columns:auto 1fr}}
.cal-num{display:grid;gap:4px;justify-items:center;text-align:center}
.cal-num b{font-size:3.6rem;line-height:1;font-weight:900;letter-spacing:-.04em}
.cal-num span:last-child{color:var(--suave);font-size:.9rem}
.cal-barras{display:grid;gap:8px}
.barra{display:grid;grid-template-columns:36px 1fr 40px;gap:10px;align-items:center;font-size:.85rem;color:var(--suave)}
.barra i{height:9px;border-radius:99px;background:var(--borde);overflow:hidden;display:block}
.barra b{display:block;height:100%;background:#f59e0b;border-radius:99px}
.ad{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:1.6rem}
.ad figure{margin:0;position:relative}
.ad img{width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:var(--radio)}
.ad figcaption{position:absolute;top:10px;left:10px;z-index:1;background:rgba(0,0,0,.65);color:#fff;font-size:.75rem;font-weight:800;padding:.25em .7em;border-radius:999px}
.ad figcaption.des{background:var(--color);color:var(--sobre)}
.cart-fab{position:fixed;left:16px;bottom:84px;z-index:41;width:56px;height:56px;border-radius:50%;border:0;background:var(--color);color:var(--sobre);font-size:1.5rem;cursor:pointer;box-shadow:0 10px 26px -6px rgba(0,0,0,.45)}
.cart-fab span{position:absolute;top:-2px;right:-2px;min-width:22px;height:22px;border-radius:999px;background:var(--acento);color:var(--sobre-acento);font-size:.75rem;font-weight:800;display:grid;place-items:center;padding:0 5px}
@media(min-width:900px){.cart-fab{bottom:24px}}
.cart{position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.5);display:flex;justify-content:flex-end}
.cart[hidden]{display:none}
.cart-panel{width:min(440px,100%);height:100%;overflow-y:auto;background:var(--fondo);padding:20px;display:flex;flex-direction:column;gap:12px}
.cart-cab{display:flex;justify-content:space-between;align-items:center;font-size:1.2rem}
.cart-cab button{border:0;background:none;color:inherit;font-size:1.3rem;cursor:pointer}
.cart-items{list-style:none;padding:0;margin:0;display:grid;gap:10px}
.cart-items li{display:grid;grid-template-columns:1fr auto;gap:4px 10px;align-items:center;border:1px solid var(--borde);border-radius:var(--radio);padding:10px 12px}
.cart-items .q{display:inline-flex;align-items:center;gap:8px}
.cart-items .q button{width:28px;height:28px;border-radius:50%;border:1px solid var(--borde);background:var(--sup);color:inherit;cursor:pointer;font-size:1rem}
.cart-vacio{color:var(--suave);text-align:center}
.cart-total{font-size:1.2rem;margin:0;text-align:right}
.pie{padding:36px 0 110px;color:var(--suave);font-size:.9rem;border-top:1px solid var(--borde)}
.pie nav{display:flex;gap:18px;justify-content:center;flex-wrap:wrap}
.fijo{position:fixed;inset:auto 0 0 0;z-index:40;padding:10px 14px calc(10px + env(safe-area-inset-bottom));background:color-mix(in srgb,var(--fondo) 92%,transparent);backdrop-filter:blur(10px);border-top:1px solid var(--borde);transform:translateY(120%);transition:transform .25s}
.fijo.ver{transform:none}
.fijo .btn{width:100%}
@media(min-width:900px){.fijo{display:none}}
.wa{position:fixed;right:16px;bottom:84px;z-index:41;width:56px;height:56px;border-radius:50%;background:#25d366;display:grid;place-items:center;box-shadow:0 10px 26px -6px rgba(0,0,0,.45);text-decoration:none}
.wa svg{width:30px;height:30px;fill:#fff}
@media(min-width:900px){.wa{bottom:24px}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
"""

WA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>'

JS_BASE = r"""
(function(){
var d=document,$=function(s,r){return(r||d).querySelector(s)},$$=function(s,r){return Array.prototype.slice.call((r||d).querySelectorAll(s))};
var t0=Date.now(),AJ=window.__PS||{};
function ev(n){try{if(window.fbq)fbq('track',n==='Lead'?'Lead':n);if(window.ttq)ttq.track(n==='Lead'?'SubmitForm':n);if(window.gtag)gtag('event',n==='Lead'?'generate_lead':n)}catch(e){}}
d.addEventListener('click',function(e){var a=e.target.closest&&e.target.closest('a[href^="#"]');if(!a)return;var el=d.getElementById(a.getAttribute('href').slice(1));if(el){e.preventDefault();el.scrollIntoView({behavior:'smooth'})}});
if(AJ.vista){
 $$('a[href]').forEach(function(a){if(a.getAttribute('href').charAt(0)!=='#'){a.target='_blank';a.rel='noopener'}});
 d.addEventListener('click',function(e){var b=e.target.closest&&e.target.closest('[data-bid]');if(b){e.preventDefault();e.stopPropagation();parent.postMessage({pincel:'bloque',id:b.getAttribute('data-bid')},'*')}},true);
 var st=d.createElement('style');st.textContent='[data-bid]{cursor:pointer}[data-bid]:hover{outline:2px dashed var(--color);outline-offset:-3px}';d.head.appendChild(st)}

var cartF=$('form[data-cart]');
if(cartF){
 var K='ps_cart_'+(AJ.id||'x'),items=[];
 try{items=JSON.parse(localStorage.getItem(K)||'[]')}catch(e){items=[]}
 var panel=$('.cart'),lista=$('.cart-items'),vacio=$('.cart-vacio'),tot=$('[data-cart-total]'),nEl=$('[data-cart-n]');
 function num(s){var m=String(s).replace(/[^\d.,]/g,'');if(!m)return 0;m=m.replace(/[.,](?=\d{3}(\D|$))/g,'').replace(',','.');return parseFloat(m)||0}
 function din(n){return '$ '+Math.round(n).toLocaleString('es-CO')}
 function guardar(){try{localStorage.setItem(K,JSON.stringify(items))}catch(e){}}
 function pintar(){
  lista.textContent='';var suma=0,cant=0;
  items.forEach(function(it,i){
   suma+=num(it.p)*it.q;cant+=it.q;
   var li=d.createElement('li'),a=d.createElement('span'),b=d.createElement('b'),q=d.createElement('span');
   a.textContent=it.n;b.textContent=din(num(it.p)*it.q);q.className='q';
   [['−',-1],[String(it.q),0],['+',1]].forEach(function(x){
    if(x[1]===0){var s=d.createElement('span');s.textContent=x[0];q.appendChild(s);return}
    var bt=d.createElement('button');bt.type='button';bt.textContent=x[0];bt.setAttribute('aria-label',x[1]<0?'Quitar uno':'Agregar uno');
    bt.addEventListener('click',function(){it.q+=x[1];if(it.q<=0)items.splice(i,1);guardar();pintar()});q.appendChild(bt)});
   li.appendChild(a);li.appendChild(b);li.appendChild(q);lista.appendChild(li)});
  tot.textContent=din(suma);nEl.textContent=cant;nEl.style.display=cant?'grid':'none';
  vacio.style.display=items.length?'none':'block';cartF.style.display=items.length?'':'none'}
 $$('[data-add]').forEach(function(bt){bt.addEventListener('click',function(){
  var n=bt.getAttribute('data-n'),p=bt.getAttribute('data-p'),f=items.filter(function(x){return x.n===n})[0];
  if(f)f.q++;else items.push({n:n,p:p,q:1});
  guardar();pintar();var o=bt.textContent;bt.textContent='✓ Agregado';setTimeout(function(){bt.textContent=o},900)})});
 $('[data-cart-open]').addEventListener('click',function(){panel.hidden=false});
 $('[data-cart-close]').addEventListener('click',function(){panel.hidden=true});
 panel.addEventListener('click',function(e){if(e.target===panel)panel.hidden=true});
 d.addEventListener('keydown',function(e){if(e.key==='Escape')panel.hidden=true});
 window.__cartLleno=function(){
  var s=0;items.forEach(function(it){s+=num(it.p)*it.q});
  cartF.elements.pedido.value=items.map(function(it){return it.q+' x '+it.n+(it.p?' ('+it.p+')':'')}).join('\n');
  cartF.elements.total.value=din(s);return items.length>0};
 window.__cartVaciar=function(){items=[];guardar();pintar()};
 pintar()}
$$('.pg-th').forEach(function(b){b.addEventListener('click',function(){var m=$('.pg-main');if(!m)return;m.src=b.getAttribute('data-s');var s=b.getAttribute('data-ss');if(s)m.srcset=s;else m.removeAttribute('srcset');$$('.pg-th').forEach(function(x){x.classList.toggle('on',x===b)})})});
$$('input[name=paquete]').forEach(function(r){r.addEventListener('change',function(){$$('form[data-f] input[name=oferta]').forEach(function(o){if(o.value===r.value)o.checked=true})})});
var fijo=$('.fijo');
if(fijo){var ped=$('#pedido'),hero=$('.hero')||d.body;
 if('IntersectionObserver' in window){new IntersectionObserver(function(es){var v=es[0];fijo.classList.toggle('ver',!v.isIntersecting&&v.boundingClientRect.top<0)},{threshold:0}).observe(hero)}
 else fijo.classList.add('ver');
 if(ped&&'IntersectionObserver' in window)new IntersectionObserver(function(es){if(es[0].isIntersecting)fijo.classList.remove('ver')},{threshold:.2}).observe(ped)}
$$('.reloj').forEach(function(r){
 var k='ps_c_'+(AJ.id||'x'),min=+r.getAttribute('data-min')||15,fin;
 try{fin=+localStorage.getItem(k);if(!fin||fin<Date.now()){fin=Date.now()+min*60000;localStorage.setItem(k,fin)}}catch(e){fin=Date.now()+min*60000}
 var h=$('[data-h]',r),m=$('[data-m]',r),s=$('[data-s]',r);
 function p(n){return(n<10?'0':'')+n}
 function tic(){var q=Math.max(0,fin-Date.now()),S=Math.floor(q/1000);h.textContent=p(Math.floor(S/3600));m.textContent=p(Math.floor(S%3600/60));s.textContent=p(S%60);if(q<=0){try{localStorage.removeItem(k)}catch(e){}}}
 tic();setInterval(tic,1000)});
$$('[data-yt]').forEach(function(b){b.addEventListener('click',function(){var f=d.createElement('iframe');f.className='video';f.allow='autoplay; encrypted-media; picture-in-picture';f.allowFullscreen=true;f.src='https://www.youtube-nocookie.com/embed/'+b.getAttribute('data-yt')+'?autoplay=1&rel=0';b.replaceWith(f)})});
var tsCargado=false;
function cargarTS(){if(tsCargado||!AJ.ts)return;tsCargado=true;var s=d.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;s.onload=function(){$$('[data-ts]').forEach(function(el){try{turnstile.render(el,{sitekey:AJ.ts,theme:'auto',language:'es'})}catch(e){}})};d.head.appendChild(s)}
$$('form[data-f]').forEach(function(f){
 f.addEventListener('focusin',cargarTS,{once:true});
 if('IntersectionObserver' in window)new IntersectionObserver(function(es,o){if(es[0].isIntersecting){cargarTS();o.disconnect()}},{rootMargin:'400px'}).observe(f);
 f.addEventListener('submit',function(e){
  e.preventDefault();
  var msg=$('.msg',f),btn=$('button[type=submit]',f);
  if(f.hasAttribute('data-cart')&&!window.__cartLleno()){f.querySelector('.msg').textContent='Tu carrito está vacío.';return}
  if(!f.checkValidity()){f.reportValidity&&f.reportValidity();return}
  msg.className='msg';msg.textContent='';
  var o={};new FormData(f).forEach(function(v,k){o[k]=v});
  o._t=Math.round((Date.now()-t0)/1000);o._url=location.href.split('#')[0];o._ref=d.referrer||'';
  new URLSearchParams(location.search).forEach(function(v,k){if(/^(utm_|fbclid|ttclid|gclid)/.test(k))o[k]=v});
  function exito(){
   ev('Lead');if(f.hasAttribute('data-cart'))window.__cartVaciar();
   var txt=f.getAttribute('data-exito'),w='';
   if(AJ.wa&&AJ.wac){var n=o.nombre||'',of=o.oferta?(' ('+o.oferta+')'):'';w='<a class="btn" style="margin-top:14px" target="_blank" rel="noopener" href="https://wa.me/'+AJ.wa+'?text='+encodeURIComponent('Hola, soy '+n+'. Acabo de hacer mi pedido'+of+'. Quiero confirmarlo.')+'">Confirmar por WhatsApp</a>'}
   var box=d.createElement('div');box.className='exito';box.setAttribute('role','status');
   var b=d.createElement('b');b.textContent='🎉 ¡Pedido recibido!';var p=d.createElement('p');p.textContent=txt;box.appendChild(b);box.appendChild(p);if(o.metodo==='anticipado'){var pg=d.createElement('div');pg.style.cssText='margin-top:12px;padding:12px;border:1px dashed var(--color);border-radius:var(--radio)';var pt=d.createElement('b');pt.textContent=o.total?('Total a pagar: '+o.total):'Pago anticipado';pg.appendChild(pt);if(AJ.pi){var pi=d.createElement('p');pi.style.whiteSpace='pre-line';pi.textContent=AJ.pi;pg.appendChild(pi)}if(AJ.pl){var pa=d.createElement('a');pa.className='btn';pa.target='_blank';pa.rel='noopener';pa.href=AJ.pl;pa.textContent='Pagar ahora';pg.appendChild(pa)}box.appendChild(pg)}if(w){var tmp=d.createElement('div');tmp.innerHTML=w;box.appendChild(tmp.firstChild)}
   f.replaceWith(box);box.scrollIntoView({block:'center',behavior:'smooth'})}
  btn.disabled=true;var antes=btn.textContent;btn.textContent='Enviando…';
  if(f.hasAttribute('data-vista')){setTimeout(exito,500);return}
  fetch(f.action,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(o)})
   .then(function(r){return r.json().catch(function(){return{}}).then(function(j){return{ok:r.ok,j:j}})})
   .then(function(x){if(!x.ok)throw new Error(x.j&&x.j.error||'No pudimos enviar tu pedido. Inténtalo de nuevo.');exito()})
   .catch(function(err){btn.disabled=false;btn.textContent=antes;msg.textContent=err.message||'No pudimos enviar tu pedido. Inténtalo de nuevo.';try{window.turnstile&&turnstile.reset()}catch(e){}})
 })});
function pix(){
 if(AJ.fb){!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,d,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init',AJ.fb);fbq('track','PageView')}
 if(AJ.tt){!function(w,D,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.load=function(e){var n='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{};ttq._i[e]=[];ttq._i[e]._u=n;ttq._t=ttq._t||{};ttq._t[e]=+new Date;var o=D.createElement('script');o.type='text/javascript';o.async=!0;o.src=n+'?sdkid='+e+'&lib='+t;var a=D.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};ttq.load(AJ.tt);ttq.page()}(window,d,'ttq')}
 if(AJ.ga){var s=d.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+AJ.ga;d.head.appendChild(s);window.dataLayer=window.dataLayer||[];window.gtag=function(){dataLayer.push(arguments)};gtag('js',new Date());gtag('config',AJ.ga)}
}
if(AJ.fb||AJ.tt||AJ.ga){window.addEventListener('load',function(){(window.requestIdleCallback||function(f){setTimeout(f,1200)})(pix)})}
})();
"""


# ---------------------------------------------------------------- página completa

def render(
    contenido: dict,
    nombre: str,
    modo: str = "publica",
    accion: str = "",
    resolver: Resolver | None = None,
    base: str = "",
    sitio_id: str = "",
) -> str:
    c = Ctx(contenido or {}, nombre, modo, accion, resolver, base)
    t, aj = c.tema, c.aj
    col = color(t.get("color"), TEMA_BASE["color"])
    acc = color(t.get("acento"), TEMA_BASE["acento"])
    pal = PALETAS.get(t.get("modo"), PALETAS["claro"])
    fuente = FUENTES.get(t.get("fuente"), FUENTES["moderna"])
    try:
        radio = max(0, min(32, int(t.get("radio", 14))))
    except (TypeError, ValueError):
        radio = 14

    cuerpo = []
    for i, b in enumerate(c.bloques):
        fn = BLOQUES.get(str(b.get("tipo")))
        if fn is None:
            continue
        datos = b.get("datos") if isinstance(b.get("datos"), dict) else {}
        html_bloque = fn(c, datos, i)
        if modo == "vista" and html_bloque:  # en el editor, cada bloque se puede tocar para editarlo
            bid = re.sub(r"[^a-zA-Z0-9_-]", "", str(b.get("id", "")))
            html_bloque = re.sub(r"^<(\w+)", lambda m: f'<{m.group(1)} data-bid="{bid}"', html_bloque, count=1)
        cuerpo.append(html_bloque)
    avisos = [x for x, b in zip(cuerpo, c.bloques) if b.get("tipo") == "aviso"]
    pies = [x for x, b in zip(cuerpo, c.bloques) if b.get("tipo") == "pie"]
    medio = [x for x, b in zip(cuerpo, c.bloques) if b.get("tipo") not in ("aviso", "pie")]

    titulo = str(aj.get("titulo_seo") or nombre or "Sitio")[:70]
    desc = str(aj.get("descripcion") or "")[:180]
    idioma = re.sub(r"[^a-zA-Z\-]", "", str(aj.get("idioma") or "es"))[:8] or "es"
    wa_num = SOLO_DIGITOS.sub("", str(aj.get("whatsapp") or ""))
    wa_num = wa_num if 7 <= len(wa_num) <= 15 else ""

    cab = [
        '<meta charset="utf-8">',
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">',
        f"<title>{e(titulo)}</title>",
        f'<meta name="description" content="{e(desc)}">' if desc else "",
        f'<meta name="theme-color" content="{col}">',
        f'<meta property="og:title" content="{e(titulo)}"><meta property="og:type" content="website">',
        f'<meta property="og:description" content="{e(desc)}">' if desc else "",
    ]
    og = imagen_ok(aj.get("og_imagen"))
    if og:
        src_og = c.resolver(og)["src"]
        origen = re.match(r"^https?://[^/]+", c.base)
        if src_og.startswith("/") and origen:
            src_og = origen.group(0) + src_og  # las redes sociales piden la dirección completa
        if src_og.startswith("https://"):
            cab.append(f'<meta property="og:image" content="{e(src_og)}">')
    if c.base:
        cab.append(f'<link rel="canonical" href="{e(c.base)}">')
    if modo != "vista":
        cab.append('<meta name="robots" content="index,follow">' if aj.get("indexar", True) else '<meta name="robots" content="noindex">')
    else:
        cab.append('<meta name="robots" content="noindex">')
    if c.primera_imagen:
        p = c.primera_imagen
        extra = f' imagesrcset="{e(p["srcset"])}" imagesizes="{e(p["sizes"])}"' if p.get("srcset") else ""
        cab.append(f'<link rel="preload" as="image" href="{e(p["src"])}" fetchpriority="high"{extra}>')

    ids = {}
    if re.match(r"^\d{5,20}$", str(aj.get("pixel_meta", ""))):
        ids["fb"] = str(aj["pixel_meta"])
    if re.match(r"^[A-Za-z0-9]{8,30}$", str(aj.get("pixel_tiktok", ""))):
        ids["tt"] = str(aj["pixel_tiktok"])
    if re.match(r"^G-[A-Z0-9]{4,14}$", str(aj.get("ga4", ""))):
        ids["ga"] = str(aj["ga4"])
    if modo == "vista":
        ids = {}
    cfg = {"id": sitio_id, **ids}
    if modo == "vista":
        cfg["vista"] = True
    if c.turnstile and modo != "vista":
        cfg["ts"] = aj["turnstile_sitekey"]
    if aj.get("pago_anticipado"):
        if str(aj.get("pago_instrucciones", "")).strip():
            cfg["pi"] = str(aj["pago_instrucciones"])[:300]
        enlace_pago = url_ok(aj.get("pago_enlace"))
        if enlace_pago.startswith("https://"):
            cfg["pl"] = enlace_pago
    if wa_num:
        cfg["wa"] = wa_num
        cfg["wac"] = bool(aj.get("whatsapp_confirmar", True))

    variables = (
        f"--color:{col};--acento:{acc};--sobre:{contraste(col)};--sobre-acento:{contraste(acc)};--radio:{radio}px;"
        f'--fuente:{fuente};--fondo:{pal["fondo"]};--texto:{pal["texto"]};--sup:{pal["sup"]};--borde:{pal["borde"]};--suave:{pal["suave"]}'
    )
    fijo = ""
    if c.usa_form and str(aj.get("barra_fija", "")).strip():
        fijo = f'<div class="fijo"><a class="btn" href="#pedido">{e(aj["barra_fija"])}</a></div>'
    wa_btn = ""
    if wa_num:
        enlace = wa_enlace(wa_num, str(aj.get("whatsapp_mensaje") or "Hola, quiero más información."))
        wa_btn = f'<a class="wa" href="{e(enlace)}" target="_blank" rel="noopener" aria-label="Escríbenos por WhatsApp">{WA_SVG}</a>'

    # `</` dentro de JSON en un <script> podría cerrar la etiqueta: se neutraliza
    cfg_js = json.dumps(cfg, ensure_ascii=False).replace("</", "<\\/")
    return (
        f'<!doctype html><html lang="{e(idioma)}"><head>{"".join(cab)}<style>:root{{{variables}}}{CSS}</style></head><body>'
        f'{"".join(avisos)}<main>{"".join(medio)}</main>{"".join(pies)}{fijo}{wa_btn}{html_carrito(c) if c.carrito else ""}'
        f'<script>window.__PS={cfg_js};{JS_BASE}</script></body></html>'
    )
