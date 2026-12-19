# Pincel IA 🎨

**Tu estudio de imágenes para vender más.** Pincel IA conecta **Claude**, que escribe los prompts con tu skill de ventas para WhatsApp y Chatea Pro, con **ChatGPT**, que crea las imágenes con tu suscripción. Todo queda organizado en una app web profesional.

```
1. Claude (skill de ventas) ──crear_campana──►  PINCEL IA
2. ChatGPT ◄──obtener_prompts── "Trae la campaña crema black friday y crea las imágenes"
3. ChatGPT crea las imágenes
4. "Enviar a la plataforma" ──subir_imagen──►  PINCEL IA  (o las arrastras a la campaña)
5. En la app: links públicos, ZIP, biblioteca… listas para Chatea Pro
```

## La app

| Sección | Para qué |
|---|---|
| **Inicio** | Resumen: campañas, imágenes, pendientes, actividad de la semana y campañas recientes. |
| **Campañas** | Cada promoción con sus prompts e imágenes. Arrastra imágenes (todas juntas o una por tarjeta), reemplaza, edita prompts, copia links públicos, descarga ZIP y copia la frase para ChatGPT. Se actualiza sola mientras ChatGPT envía imágenes. |
| **Biblioteca** | Todas tus imágenes en un solo lugar, con filtro por campaña y visor a pantalla completa. |
| **Landing** | Adaptar landings a tu mercado: importar sus imágenes, decidir qué se edita, verificar medidas y descargar el paquete de entrega. Incluye la página **Mercado**. |
| **Conexiones** | La URL del conector, cómo conectarlo a ChatGPT y Claude, y frases listas para copiar. |

Tiene inicio de sesión con contraseña, modo claro y oscuro, y funciona en el celular.

### Agregar módulos nuevos
La app está pensada para crecer:
1. **Interfaz:** crea la página en `src/pages/`, añádela al menú en `src/components/Layout.tsx` (lista `GRUPOS`) y registra la ruta en `src/App.tsx`.
2. **Datos y API:** añade tablas en `pincel_ia/db.py` y rutas en `pincel_ia/api.py`.
3. **Herramientas para ChatGPT y Claude:** añádelas en `pincel_ia/conector.py`.

## Con el mockup de tu producto
1. **Envía a Claude el mockup** (o la foto real) del producto y pídele la campaña.
2. **Claude lo mira y escribe los prompts** describiendo el producto con detalle (forma, colores, etiqueta, logo) y los guarda en Pincel IA.
3. **El mockup queda como "Producto de referencia" de la campaña.** Claude lo guarda solo si tiene un link a la imagen o trabaja con archivos (Claude Code). En claude.ai, Claude no puede pasar el archivo al conector, así que lo arrastras tú una vez en la sección *Producto de referencia*; Claude te da el link.
4. **ChatGPT recibe el mockup junto con cada lote de prompts** y la instrucción de mantener el producto idéntico en todas las imágenes. Si ChatGPT no lo ve, adjúntale el mockup en el chat una vez.

## Sin límite de imágenes
Una campaña puede tener **cualquier cantidad de prompts e imágenes** (7, 150, 1.000…):
- **Claude** crea la campaña con todos los prompts y puede seguir agregando más con `agregar_prompts`.
- **ChatGPT** trabaja **por lotes**: trae los siguientes prompts pendientes, crea esas imágenes, las envía y pide el siguiente lote, hasta que no falte ninguna. Si quieres que lo haga todo seguido, dile: *"continúa con todos los lotes hasta terminar, enviando cada uno a la plataforma"*.
- **En la app** puedes arrastrar cientos de imágenes de una vez: se suben en tandas y ves el avance. La campaña tiene filtros (Todas / Faltan / Listas) y la biblioteca carga más imágenes a medida que bajas.

## Sección Landing
Adapta una landing a tu mercado, con el flujo de la plantilla de trabajo:

1. **Mercado** (menú *Landing → Mercado*): país de venta, moneda e idioma son obligatorios; tienda, transportadoras confirmadas, medios de pago y condiciones de envío se completan cuando hacen falta. Lo que no se sabe queda vacío, no se inventa.
2. **Importar las imágenes**: pega la dirección de la landing y Pincel IA trae las imágenes en el orden de la página (con vista de móvil), incluidas las de carga diferida, `srcset`, `<picture>` y fondos CSS, y **mide cada archivo original**. Si la página las carga con JavaScript, las arrastras en orden.
3. **Clasificar** por contenido visible (landing de imágenes, ficha de producto o híbrida) y **decidir imagen por imagen**: intacta o editar, con la instrucción de qué cambiar y si es banner o carrusel.
4. **Precios**: se pregunta **siempre**, en cada landing, si se conservan o se cambian. Elegir "cambiar" exige los importes nuevos; sin ellos no se puede cerrar la entrega.
5. **Editar solo lo necesario**: ChatGPT recibe las imágenes marcadas con su instrucción (botón *Enviar a ChatGPT*) y sube cada edición. La plataforma **compara su ancho y alto con el original**: si coincide, queda; si tiene la misma proporción, se reescala sin deformar; si la proporción cambia, **no se acepta** y hay que rehacerla (nunca se recorta ni se agregan márgenes).
6. **Entrega** (botón *Descargar paquete*): `originales/`, `finales/` (banners numerados en su orden real, editados o intactos), `complementos/` (carruseles), más `brief.md`, `informe.md`, `GUIA.md` y `manifiesto.json`. Solo se marca como lista cuando no queda nada pendiente.

Con *Revisión con Claude* se copia un mensaje para que Claude revise la landing con el conector (mira las imágenes, anota precios, banderas, transportadoras y registra la revisión). Por seguridad, Pincel IA no importa direcciones de redes internas.

Herramientas del conector para landings: `obtener_mercado`, `crear_landing`, `importar_landing`, `registrar_auditoria`, `estado_landing`, `obtener_ediciones` y `subir_edicion`.

## Botón "Enviar a ChatGPT"
Dentro de cada campaña, el botón **Enviar a ChatGPT** abre ChatGPT con el mensaje ya escrito (nombre de la campaña, cuántos prompts faltan y la orden de subir cada imagen apenas se cree) y lo copia al portapapeles por si no se escribe solo. Solo tienes que **activar el conector Pincel IA en ese chat** (botón **+ → Pincel IA**) y pulsar enviar. Con el conector activo, ChatGPT trae los prompts, crea las imágenes y las sube solas, y los avisos llegan a la plataforma.

## Habilidades
La página **Habilidades** (menú *Integraciones*) muestra todo lo que Claude y ChatGPT pueden hacer con Pincel IA, leído **directamente del conector**, así que cuando se agregan herramientas nuevas aparecen solas. Incluye:
- **Flujos listos:** mensajes para copiar (o abrir en ChatGPT) que usan cada habilidad: crear una campaña, crear sus imágenes, traer los links, configurar el mercado, revisar una landing, editar sus imágenes y ver qué falta.
- **Herramientas disponibles**, agrupadas por sección (Campañas y Landing), con quién la usa, si solo consulta o guarda datos, y sus parámetros. El total debe coincidir con lo que muestra ChatGPT: si no coincide, hay que actualizar el complemento.
- **Otros conectores por llegar** (Chatea Pro, WhatsApp Business, Dropi, Google Drive), marcados como no disponibles hasta contar con su API y una clave de acceso.

## Si ChatGPT no encuentra una herramienta nueva
ChatGPT guarda la lista de herramientas del conector al crearlo. Cuando se agregan herramientas nuevas (como las de Landing), hay que **actualizar el complemento** en *Configuración → Complementos → Pincel IA* (botón de actualizar) o eliminarlo y crearlo otra vez con la misma dirección y *Sin autenticación*; luego, abrir un chat nuevo y activar Pincel IA.

## Notificaciones en la plataforma
Pincel IA te avisa solo, sin que tengas que recargar, cuando algo pasa:
- **Claude** crea una campaña o agrega prompts.
- **ChatGPT** recoge un lote de prompts y va enviando imágenes (se agrupan: "ChatGPT envió 6 imágenes · 6/20").
- La **campaña queda completa**, o una imagen **no se pudo recibir** (con el motivo).

Los avisos salen como mensaje emergente, en la **campanita** (arriba a la izquierda, con el número de sin leer), en el título de la pestaña y, si lo activas en el panel, como **aviso del navegador** aunque estés en otra pestaña. En **Conexiones** ves cuándo fue la última actividad de ChatGPT y de Claude, lo que confirma que el conector funciona.

## Sitios y tiendas (constructor + Cloudflare)

Menú **Sitios y tiendas**: crea landings y tiendas propias con editor de bloques y vista previa en vivo (clic en la vista para editar el bloque).

- **Plantillas:** landing de venta contra entrega, **página de producto premium** (galería con miniaturas, paquetes «compra más y ahorra», barra de stock, calificaciones, antes y después, comparativa y pasos), tienda con catálogo, captación de contactos y en blanco.
- **Bloques:** aviso, portada, beneficios, producto y precio, catálogo, galería, video (carga al tocar), testimonios, cuenta regresiva, garantía, formulario de pedido, preguntas frecuentes, texto y pie.
- **Rapidez:** cada sitio es un solo HTML con el CSS dentro, sin frameworks ni fuentes externas; imágenes en WebP con varios tamaños, pixeles de Meta/TikTok/GA4 que cargan al final.
- **Seguridad:** todo texto se escapa, los enlaces se validan y no hay bloque de HTML libre.
- **Formularios:** llegan a la pestaña **Envíos** (con aviso en la campanita, WhatsApp directo y CSV).
- **Cloudflare:** pestaña **Publicar** → descarga un proyecto listo para `npx wrangler deploy`: la landing como archivos estáticos desde el borde, formulario en `/api/f` con Turnstile y límite por visitante, pedidos en D1 y **panel de pedidos propio en `/admin`** (clave `ADMIN_KEY`, estados nuevo/confirmado/enviado/entregado/cancelado, WhatsApp directo y CSV). Todo vive en Cloudflare, sin depender de otro servidor. Opcional: reenviar también cada pedido, firmado con HMAC, a este panel. El `LEEME.md` del paquete trae los pasos.
- **Carrito de compras:** en Ajustes → Tienda, con un catálogo de productos, los clientes agregan varios productos, ven el total y confirman el pedido (llega a Envíos con el detalle y el total). Pago contra entrega; los precios deben llevar números.
- **Desde Claude y ChatGPT:** herramientas `crear_sitio`, `listar_sitios`, `obtener_sitio`, `actualizar_bloque` y `actualizar_sitio` para que escriban el contenido por ti (al agregarlas, actualiza el complemento en ChatGPT como se explica más abajo).
- **Publicar con un clic (y automático):** con `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` en las variables del servidor, la pestaña **Publicar** sube la landing, crea la base D1 y activa `/admin` sin ZIP ni comandos. Con «Publicar automáticamente al guardar», cada edición se actualiza sola unos segundos después. También existe la herramienta `publicar_sitio` para Claude y ChatGPT. Sigue el protocolo de `wrangler deploy` (hash BLAKE3, sesión de subida, metadatos del Worker).
- **Pagos en la tienda:** en Ajustes → Tienda se activa pago contra entrega y/o pago anticipado; el cliente elige al pedir. El anticipado muestra tus instrucciones (Nequi, cuenta…) y un botón «Pagar ahora» con el link de pago de tu pasarela (Wompi, Mercado Pago, PayU, Stripe…).
- **Vista pública opcional** en Pincel: `/s/<nombre>`.

### Constructor propio (sin Shopify): estructura y fases

Todo lo nuevo del constructor es independiente del código anterior de Shopify, que no se toca.

**Estructura prevista**
- `tienda/`: reservada; las páginas hoy las sirve la API.
- `admin/`: reservada; el panel hoy vive en la API, en `/admin`.
- `api/`: backend en Cloudflare Workers + KV/D1.
- `docs/`: decisiones y notas.

**Fases** (estado según tu hoja de ruta, y cuánto cubre este repositorio)

| # | Fase | Tu estado | En este repositorio |
|---|---|---|---|
| 1 | Base y landings con formulario contra entrega | Hecho | Hecho: editor de bloques, formulario y envíos |
| 2 | Catálogo y carrito | Hecho | Hecho: bloque de catálogo y carrito (Ajustes → Tienda) |
| 3 | Checkout y pedidos contra entrega | Hecho; falta pago anticipado | Contra entrega hecho; pago anticipado pendiente |
| 4 | Panel de administración | Hecho | Hecho: pestañas Diseño, Ajustes, Publicar y Envíos |
| 5 | Despliegue en Cloudflare desde GitHub Actions | Listo, pendiente de secretos | Paquete `wrangler` listo; el flujo de GitHub Actions no está aquí |

Código: `pincel_ia/sitio_render.py` (HTML), `sitios.py` (datos), `sitio_publicar.py` (paquete), `cloudflare/worker.js`, `api_sitios.py`; interfaz en `src/pages/Sitio*.tsx` y `src/sitios/`.

## Utilidad y Admin Aliclick (menú Negocio)

Dos paneles **en vivo** (se actualizan solos cada 30 s) para tus pedidos contra entrega. Hoy muestran **datos de ejemplo** para ver la estructura; la fuente real es intercambiable.

- **Utilidad:** utilidad de entregados, ventas, ticket promedio, tasa de entrega, por cobrar, utilidad esperada, devueltos, descuento por devoluciones (configurable) y gráficos por día y por semana (ventas / utilidad / pedidos), con selector de período.
- **Admin Aliclick:** alertas (novedades, oficina pasados del plazo, sin despachar), KPIs, semáforo de transportadoras, pedidos por estado, tendencia diaria, pedidos por departamento, productos más vendidos y tabla de pedidos con filtros; pestañas Oficina, Proveedores, Novedades, Rendimiento y Pagos.
- **Conectar Aliclick:** falta la documentación de su API. Cuando se tenga: definir `ALICLICK_API_URL` y `ALICLICK_API_KEY` y `PINCEL_FUENTE_PEDIDOS=aliclick`, y completar el conector en `pincel_ia/utilidad.py` y `pincel_ia/operacion.py` (convertir cada pedido al formato normalizado que está documentado al inicio de cada archivo). El resto del panel no cambia.

## Editor de video

Menú **Video**: un editor por línea de tiempo, al estilo CapCut, que funciona dentro de tu navegador. No sube nada al servidor, así que también funciona en Vercel sin límites de tamaño.

- **Plantillas:** Lanzamiento, Oferta relámpago, Antes y después, Catálogo, Testimonio e Intro de YouTube. Eliges tus fotos o videos y queda armado con cortes, transiciones, efectos y textos.
- **Pistas:** dos de texto, superposición, video principal (magnética: los clips quedan seguidos) y dos de audio.
- **Cortes:**
  - Dividir en el cabezal (S).
  - Recortar hasta el cabezal (Q quita lo anterior, W lo posterior) o arrastrando los bordes.
  - Mover, duplicar (Ctrl+D), borrar, deshacer y rehacer, e imán a bordes y cabezal.
  - Congelar fotograma.
- **Transiciones:** disolver, a negro, destello, empujar, subir, zoom, desenfoque, giro y barrido. Se pueden aplicar a todos los cortes de una vez.
- **Audio:**
  - Separar el audio de un video a su propia pista.
  - Extraer el audio en WAV, a la biblioteca o descargado.
  - Grabar voz en off con el micrófono mientras se reproduce el video.
  - Importar música, volumen hasta 200 %, silenciar y fundidos.
- **Imagen:**
  - Movimiento: acercar, alejar, paneos, sacudir y pulso.
  - Espejo, voltear y girar 90°, recortar bordes.
  - Escala, posición (también arrastrando en la vista previa), opacidad, velocidad de 0,1x a 8x y filtros.
  - Fondo desenfocado que rellena los bordes.
- **Textos:**
  - Estilos de venta: precio, descuento, envío gratis, últimas unidades, paga al recibir y llamado a WhatsApp.
  - Animaciones: fundido, subir, zoom, deslizar, pop, rebote y máquina de escribir.
  - Stickers (emojis).
  - **Subtítulos desde un guion:** pegas el texto y se reparten a lo largo del video.
- **Formatos:** 9:16, 16:9, 1:1 y 4:5.
- **Exportar:**
  - Video en **MP4 real** (H.264 + audio, con la duración exacta y la cabecera al inicio, así que abre en cualquier reproductor y se puede adelantar), en 720p o 1080p, a 30 o 60 fps.
  - **El archivo se llama igual que el que importaste** (por ejemplo `ficha_producto.mp4`); puedes cambiar el nombre antes de exportar.
  - O solo el audio mezclado, en WAV.
  - La exportación tarda lo mismo que dura el video. Usa Chrome o Edge en computadora; en navegadores sin WebCodecs se graba con el método anterior.
- **Guardado:** los proyectos se guardan solos en este navegador.

## Lo que tienes que saber
- **ChatGPT crea las imágenes una por una.** Si se detiene a mitad, dile "continúa". Tu plan tiene un límite de imágenes por periodo.
- **El envío automático desde ChatGPT puede fallar.** Depende de cómo ChatGPT maneje los archivos, y eso cambia seguido. Si no puede, te da el link de la campaña: descargas las imágenes y las arrastras todas juntas.
- **Necesitas ChatGPT Plus, Pro, Business o Enterprise** con el **modo desarrollador** activado para agregar el conector.

## 1. Publicarla (una sola vez)

ChatGPT solo se conecta a servidores en internet con HTTPS.

### Opción A: Vercel + Neon (gratis para empezar)
Vercel no guarda archivos en disco, así que Pincel IA usa una base de datos **Postgres (Neon)** donde guarda campañas **e imágenes**. El código lo detecta solo: con `DATABASE_URL` usa Postgres, sin ella usa SQLite.

El repositorio ya tiene el formato estándar de Vercel: la interfaz (Vite) en la raíz y el servidor en `api/index.py`. Se importa como cualquier otra app.

1. En Vercel: **Add New → Project** → elige el repositorio (rama `main`). El preset sale solo como **Vite**.
2. Abre **Environment Variables** y agrega:
   - `PINCEL_CLAVE`: la contraseña para entrar a la app.
   - `PINCEL_TOKEN`: una clave larga y aleatoria (forma parte de la URL del conector; no la compartas).
3. Pulsa **Deploy**. Si olvidas las variables, la app te muestra una página "Casi listo" con lo que falta.
4. En el proyecto, ve a **Storage → Create Database → Neon (Postgres)** y conéctala al proyecto en todos los entornos. Vercel agrega `DATABASE_URL` solo.
5. Ve a **Deployments → ⋯ → Redeploy**. Entra a tu dirección `https://TU-PROYECTO.vercel.app` con tu contraseña.
6. **Importante:** en **Settings → Deployment Protection** desactiva la protección para *Production*. Si está activa, ChatGPT y Claude no pueden llegar al conector.

Límites de Vercel que la app ya maneja:
- **Peticiones de más de 4,5 MB:** el navegador reduce las imágenes pesadas y las reparte en tandas antes de subirlas; si ChatGPT envía una más grande, el servidor la aligera al guardarla.
- **El ZIP** se arma en el navegador, porque el servidor no puede devolver archivos grandes.
- **Espacio:** el plan gratis de Neon da 0,5 GB, suficiente para cientos de imágenes. Si llegas al tope, súbelo de plan o pásate a Render.

### Opción B: Render (con disco)
1. Crea una cuenta en render.com y conecta tu GitHub.
2. *New → Blueprint* → elige este repositorio (rama `main`). Render lee `render.yaml` y te pide:
   - `PINCEL_CLAVE`: la contraseña para entrar a la app.
   - `PINCEL_URL_PUBLICA`: déjalo vacío por ahora.
3. Cuando termine, copia la URL (ej. `https://pincel-ia.onrender.com`). Ve a *Environment*, pégala en `PINCEL_URL_PUBLICA` y guarda.
4. Entra a esa URL con tu contraseña. En **Conexiones** está la URL del conector.

> Usa el plan *Starter*, que incluye disco para guardar las imágenes. En el plan gratis se borran al reiniciar.

**Otra opción:** cualquier hosting con Docker (Railway, Fly.io, un VPS). Usa el `Dockerfile`, monta un volumen en `/datos` y define las variables de `.env.example`.

## 2. Conectar ChatGPT y Claude
Los pasos están dentro de la app, en **Conexiones**. En resumen:
- **ChatGPT:** Configuración → Aplicaciones y conectores → Configuración avanzada → **Modo desarrollador** → Crear conector con la URL. En **Autenticación** elige **Sin autenticación** (no OAuth: la clave ya va dentro de la dirección).
- **claude.ai / Claude Desktop:** Configuración → Conectores → Agregar conector personalizado.
- **Claude Code:** `claude mcp add --transport http pincel-ia <URL del conector>`

## Herramientas del conector

| Herramienta | Quién la usa | Qué hace |
|---|---|---|
| `crear_campana` | Claude | Guarda nombre + todos los prompts (+ notas de estilo y links del mockup en `referencias_url`). Sin límite de cantidad. |
| `agregar_prompts` | Claude | Agrega más prompts al final de una campaña existente. |
| `subir_referencia` | Claude o ChatGPT | Guarda el mockup o foto del producto como referencia de la campaña (hasta 6). |
| `obtener_prompts` | ChatGPT | Trae el siguiente **lote** de prompts pendientes (10 por defecto, hasta 25) con instrucciones; se repite hasta terminar. |
| `subir_imagen` | ChatGPT | Envía una imagen creada a su número en la campaña. |
| `obtener_imagenes` | Claude | Links públicos de las imágenes y cuáles faltan. |
| `listar_campanas` | Ambos | Últimas campañas y su avance. |

## Desarrollo local
```bash
# Backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
PINCEL_CLAVE=prueba PINCEL_TOKEN=prueba .venv/bin/python -m pincel_ia.server   # http://localhost:8000

# Interfaz (en otra terminal, con recarga en vivo en http://localhost:5173)
npm install && npm run dev
# Para servirla desde el backend: npm run build (genera la carpeta dist)
```

## Estructura
```
pincel_ia/            Servidor (Python)
  server.py           Arranque: une app, API y conector
  conector.py         Herramientas MCP para ChatGPT y Claude
  api.py              API de la app web
  db.py               Base de datos (SQLite o Postgres)
  archivos.py         Imágenes y miniaturas (disco o base de datos)
  auth.py             Inicio de sesión
api/index.py          Punto de entrada para Vercel
vercel.json           Rutas de Vercel
src/                  Interfaz (React + TypeScript + Vite)
  pages/              Inicio, Campañas, Campaña, Biblioteca, Conexiones, Login
  components/         Menú, visor, tarjetas, ventanas, avisos
```
