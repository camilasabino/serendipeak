<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/pass.svg" />
    <img src="docs/brand/pass-ink.svg" alt="SerendiPeak" width="120" />
  </picture>
</p>

<h1 align="center">SerendiPeak</h1>

<p align="center">
  <a href="README.md">English</a> · <strong>Español</strong>
</p>

<p align="center">
  <strong>Un mundo de montañas por explorar.</strong>
</p>

<p align="center">
  SerendiPeak es una experiencia para descubrir y explorar montañas. Recorre las montañas del mundo mediante terreno 3D interactivo, mapas topográficos, geografía curada y fotografías reales, con una montaña destacada cada día.
</p>

<p align="center">
  <strong>Nota:</strong> SerendiPeak está disponible en inglés y en español (<a href="https://serendipeak.com/es">https://serendipeak.com/es</a>).
</p>

<p align="center">
  <a href="https://serendipeak.com"><strong>Explorar SerendiPeak →</strong></a>
</p>

<p align="center">
  <a href="https://github.com/camilasabino/serendipeak/actions/workflows/ci.yml?query=branch%3Amain"><img alt="CI" src="https://github.com/camilasabino/serendipeak/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <a href="https://app.codecov.io/gh/camilasabino/serendipeak"><img alt="Cobertura global" src="https://codecov.io/gh/camilasabino/serendipeak/branch/main/graph/badge.svg" /></a>
</p>

<p align="center">
  <a href="https://app.codecov.io/gh/camilasabino/serendipeak/flags"><img alt="Cobertura de la API" src="https://img.shields.io/codecov/c/github/camilasabino/serendipeak/main?flag=api&label=API" /></a>
  <a href="https://app.codecov.io/gh/camilasabino/serendipeak/flags"><img alt="Cobertura web" src="https://img.shields.io/codecov/c/github/camilasabino/serendipeak/main?flag=web&label=Web" /></a>
</p>

![El Atlas de SerendiPeak: un globo 3D con marcadores de montañas y el selector 3D / Topo, junto a un panel con los controles de filtro y orden y la lista de continentes](docs/media/atlas.es.webp)

## Qué ofrece

Cada día el sitio destaca una montaña de un catálogo curado, como invitación a explorar el paisaje y conocer el lugar que hay detrás de ella.

- **Descubre la montaña del día.** Una selección diaria, elegida según la fecha UTC, común a todos los visitantes y conservada entre reinicios.
- **Vuelve a los descubrimientos anteriores.** Cada montaña del día se conserva para siempre en un archivo cronológico en [/discoveries](https://serendipeak.com/discoveries), agrupado por mes y enlazado con la página de cada montaña.
- **Explora otra montaña.** Un botón, presente en la página de hoy y en la de cada montaña, lleva a una montaña elegida al azar. La búsqueda, el Atlas y las montañas cercanas conducen a montañas concretas.
- **Recorre el Atlas.** Todas las montañas publicadas están en [/atlas](https://serendipeak.com/atlas), sobre un globo 3D o, con el selector **3D / Topo**, sobre un mapa topográfico que agrupa en un conteo las montañas demasiado próximas para distinguirlas. Explora por continente, cordillera y subcordillera, filtra por país, rango de altitud o cordillera, y ordena por nombre o altitud. La lista, el globo y el mapa muestran el mismo conjunto; al elegir un continente, país o cordillera también se encuadra, y el mapa conserva la vista mientras se visita una montaña y se regresa.
- **Busca por nombre.** Encuentra una montaña desde cualquier página, sin distinguir mayúsculas ni acentos. La búsqueda se puede manejar con el teclado y anuncia sus resultados.
- **Explora el terreno en 3D.** Una escena de CesiumJS se abre en un punto de vista curado para cada montaña, con zoom, restablecimiento, pantalla completa, brújula, barra de escala y una órbita de 360° alrededor de la cumbre. Los marcadores se pueden ocultar, **Cómo navegar** explica el mouse, el tacto y los controles, y quienes prefieren reducir el movimiento obtienen desplazamientos directos en lugar de vuelos animados.
- **Lee la topografía.** El selector **3D / Topo** cambia el terreno por un mapa interactivo centrado en la cumbre, con curvas de nivel, relieve sombreado, glaciares, elementos cartografiados y una leyenda. **Ver el entorno** encuadra la cumbre junto con los picos cercanos que resulta útil incluir, cuando los hay. La elección se mantiene entre las montañas y el Atlas, donde la vista 3D es un globo; una visita nueva comienza en 3D.
- **Inspecciona un punto.** **Información del punto**, en el terreno o el mapa de una montaña, da las coordenadas WGS 84 de un lugar, con un botón para copiarlas, y una altitud aproximada del terreno procedente de Mapterhorn, que es una estimación y no la altitud publicada de la montaña. El clic derecho ofrece **Información de este punto** y **Copiar coordenadas**.
- **Mide distancias.** En el mapa topográfico de una montaña, **Medir distancia** suma las líneas rectas entre los puntos marcados. Sirve únicamente para la orientación geográfica: el total no es una distancia a pie ni por sendero, nada se ajusta a los caminos, y SerendiPeak no ofrece rutas, navegación, archivos GPX ni recorridos guardados. No debe usarse para orientarse en el terreno.
- **Sigue las montañas cercanas.** La página de una montaña termina con hasta tres otras montañas a menos de 1000 km de la cumbre, de la más cercana a la más lejana, con distancias aproximadas en línea recta. Las mismas vecinas se marcan en la escena 3D y en el mapa topográfico, y se señala su dirección cuando quedan fuera de la vista, de modo que una montaña lleva a la siguiente.
- **Deja espacio para la vista.** En pantallas anchas, los detalles de la montaña o el panel del Atlas se pueden contraer, los detalles de la montaña también se pueden ampliar para leer, y el escenario se puede ver en pantalla completa.
- **Elige las unidades.** En inglés se puede cambiar entre sistema métrico e imperial desde el encabezado; las altitudes, los marcadores, las barras de escala y los rangos de altitud del Atlas se ajustan, y la elección se recuerda en el navegador. En español se usa siempre el sistema métrico.
- **Comprende la geografía.** Consulta la altitud, las coordenadas, el continente, los países y la jerarquía de regiones de la montaña, con un resumen breve y, cuando existe, una descripción más extensa que se despliega en el mismo lugar.
- **Mira la montaña más allá del mapa.** Observa una fotografía real con su autor, licencia y fuente.
- **Comparte un lugar.** Cada montaña tiene una URL permanente, como la de [Aconcagua](https://serendipeak.com/mountains/aconcagua). Si el slug de una montaña cambia, su dirección anterior redirige de forma permanente a la nueva. Las páginas incluyen URL canónicas y metadatos de vista previa para redes sociales, y un control para compartir usa el menú nativo o copia el enlace.

![La página de la montaña del día en SerendiPeak, con el Cerro El Plata: su terreno 3D con el nombre y la altitud encima, junto a un panel con una fotografía, un resumen y un perfil a escala real](docs/media/today.es.webp)

![Página de SerendiPeak sobre el K2: una escena de terreno 3D de la montaña con marcadores de otras montañas y el selector 3D / Topo, junto a un panel con su altitud, cordillera, países y fotografía](docs/media/mountain-view.es.webp)

![Información del punto sobre el terreno del K2: las coordenadas WGS 84 y la altitud aproximada del terreno de un punto elegido, con un botón para copiarlas](docs/media/point-info.es.webp)

![Página de SerendiPeak sobre el Aconcagua con el panel de detalles ampliado: el terreno 3D de la cumbre junto a su fotografía, su perfil, el resumen y la descripción](docs/media/mountain-view-details.es.webp)

La experiencia pública está abierta sin necesidad de una cuenta y se adapta a pantallas pequeñas:

<p align="center">
  <img src="docs/media/mountain-view-mobile.es.webp" alt="SerendiPeak en un teléfono: la escena 3D del Cervino con sus controles y el selector 3D / Topo, sobre el nombre, la altitud y los países de la montaña" width="260" />
  <img src="docs/media/atlas-mobile.es.webp" alt="El Atlas de SerendiPeak en un teléfono: el globo con marcadores de montañas sobre la presentación del Atlas" width="260" />
</p>

<sub>Créditos de las capturas de pantalla. Terreno: Cesium World Terrain (data available from the U.S. Geological Survey, © CGIAR-CSI, produced using Copernicus data and information funded by the European Union - EU-DEM layers, data available from Land Information New Zealand, data available from data.gov.uk, data courtesy Geoscience Australia). Imágenes: Cesium World Imagery (© 2026 Microsoft Corporation, © Mapbox, © Maxar, ©CNES (2026) Distribution Airbus DS, Earthstar Geographics SIO), ambos transmitidos a través de Cesium ion. Fotografías: K2 de Zacharie Grossen, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0); Aconcagua de Jorge Díaz, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0); Cerro El Plata, "The Andes from Mendoza" de Steve Peck, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0). Dibujos del relieve, perfiles y altitud de Información del punto: [Mapterhorn](https://mapterhorn.com/attribution). Créditos y condiciones en [docs/media/README.md](docs/media/README.md#credits-and-rights).</sub>

## Flujo de trabajo editorial

Detrás del sitio público hay un espacio de trabajo editorial con autenticación, el **Studio**, construido con Django. Los editores mantienen las fichas de las montañas y la taxonomía de regiones, curan las fotografías, previsualizan borradores y ajustan el punto de vista guardado de una montaña en un editor de cámara visual, el **Camera Editor**. El editor renderiza la misma escena 3D que el sitio público; guardar una cámara requiere una confirmación en el Studio, reservada al rol Editor. La publicación está separada de la redacción, por lo que los cambios sin publicar nunca aparecen en el sitio público. La [referencia para desarrolladores](docs/engineering/developer-reference.md#editorial-studio) documenta el Studio y el flujo de la cámara.

## Arquitectura

```mermaid
flowchart LR
    Visitor["Visitante"] --> Web["Next.js + React<br/>experiencia pública"]
    Editor["Editor"] --> Studio

    subgraph Django["Servicio Django"]
        API["API REST<br/>catálogo y descubrimiento diario"]
        Studio["Studio<br/>interfaz editorial autenticada"]
    end

    Web -->|"REST sobre HTTPS"| API
    Web -->|"terreno 3D e imágenes"| Ion["Cesium ion"]
    Web -->|"estilo del mapa, teselas"| Maptoolkit["Maptoolkit Hiking<br/>cartografía"]
    Web -->|"terreno para el relieve,<br/>altitud de puntos"| Mapterhorn["Mapterhorn<br/>datos de terreno"]
    Web -->|"versiones de fotografías"| R2["Cloudflare R2<br/>versiones públicas<br/>originales privados"]
    Studio -.->|"editor de cámara,<br/>vista previa del borrador"| Web
    Studio -->|"cargas"| R2

    API --> PG[("PostgreSQL + PostGIS")]
    Studio --> PG
    Backup["Tarea programada de respaldo"] --> PG
    Backup --> R2Backup["Cloudflare R2<br/>respaldos privados"]
    Offsite["Tarea offsite<br/>(sin desplegar)"] --> R2
    Offsite --> R2Backup
    Offsite --> B2["Backblaze B2<br/>copia independiente"]
```

- **Catálogo y descubrimiento.** PostgreSQL/PostGIS es la fuente de verdad. La montaña del día es una función determinista de la fecha UTC y se persiste, de modo que todos los visitantes obtienen la misma respuesta.
- **Datos geográficos.** PostGIS almacena la ubicación de las cumbres; los continentes, los países y una jerarquía de regiones de cualquier profundidad son datos de primera clase.
- **Entrega de fotografías.** El Studio guarda cada carga como un original privado más versiones públicas (renditions). La API pública solo deriva las URL a partir de las claves almacenadas y no realiza solicitudes salientes.
- **Dos renderizadores.** El globo y el terreno 3D son de CesiumJS, con terreno e imágenes de Cesium ion. Los mapas topográficos, en las páginas de las montañas y en el Atlas, son de MapLibre GL JS dibujando el estilo Maptoolkit Hiking, con terreno para el relieve de Mapterhorn. Ningún renderizador sabe del otro: el escenario elige cuál ve el visitante.
- **Un Atlas, dos vistas.** La lista, el globo y el Atlas topográfico comparten un único estado de filtros y un único conjunto de coincidencias. El mapa conserva su propia cámara mientras el visitante está en otra parte, y agrupa por sí mismo los marcadores próximos.
- **Ciclo de vida de la escena 3D.** Al navegar entre páginas se reutiliza un mismo viewer de Cesium en lugar de volver a crear su contexto WebGL, y al cambiar a Topo permanece montado, oculto e inerte, por lo que su cámara está intacta al regresar.
- **Ciclo de vida del mapa.** El código del mapa se descarga en el primer uso, y un mapa existe solo mientras se muestra Topo. Un fallo del proveedor muestra su propio aviso y deja la vista 3D utilizable. Solo `apps/web/src/topo/maplibre/` importa MapLibre, detrás de los pequeños puertos `TopoMapScene` y `AtlasMapScene`.
- **Inspección de puntos compartida.** El estado, el formato, la consulta de altitud, la tarjeta y el menú contextual de Información del punto no conocen ninguno de los renderizadores, así que un lugar se lee igual en 3D y en el mapa.
- **Publicación.** Los borradores son invisibles para la API pública. Las vistas previas de borradores usan tokens firmados, de duración limitada y válidos para una sola montaña.
- **Buscadores.** La aplicación web sirve un `sitemap.xml` y un `robots.txt` dinámicos, construidos a partir del índice público de montañas, de modo que solo se listan las montañas publicadas. Con el español público, cada página pública y cada montaña traducida se lista en ambos idiomas con alternativas `hreflang`, y cada página declara como canónica la dirección de su propio idioma.
- **Operaciones.** La web y la API se ejecutan como imágenes de Docker separadas en Railway. Un servicio programado vuelca la base de datos a un almacenamiento privado. Una segunda tarea, definida en el repositorio con su propia imagen y su runbook, copia los archivos multimedia y los volcados a otro proveedor; todavía no hay ningún servicio de este tipo desplegado en producción.

### Decisiones de ingeniería

- **Puertos y adaptadores en el backend.** `catalog` y `discovery` contienen entidades, casos de uso y reglas puras, y no importan código de Django, DRF ni de base de datos. La persistencia, HTTP y la CLI son adaptadores, y las pruebas de arquitectura fallan cuando una importación cruza ese límite. Más detalles en la [referencia para desarrolladores](docs/engineering/developer-reference.md).
- **Los invariantes viven en la base de datos.** Restricciones, claves foráneas `PROTECT` y triggers protegen lo que nunca debe romperse: descubrimientos diarios inmutables, regiones acíclicas e inmutables, y claves de fotografías ligadas a su checksum.
- **Descubrimiento diario idempotente.** La primera solicitud de una fecha UTC inserta con `ON CONFLICT DO NOTHING` y vuelve a leer la fila almacenada, de modo que las solicitudes concurrentes convergen sin bloqueos ni reintentos. Los días almacenados son permanentes, y el archivo los pagina mediante un cursor de fecha.
- **Archivos multimedia inmutables.** Las fotografías se direccionan por contenido mediante SHA-256 y se sirven con caché inmutable de larga duración; cambiar un parámetro de una versión implica una nueva versión de rendition, nunca bytes sobrescritos.
- **API basada en contratos.** Las formas de respuesta de la implementación original se conservan como fixtures congeladas en `contracts/v1/`, verificadas byte a byte, y las pruebas de la API comparan cada respuesta con ellas.
- **Seguridad reforzada por defecto.** El acceso al Studio se deniega por defecto y se basa en roles, el inicio de sesión tiene límite de intentos, las cookies tienen un alcance restringido y son `HttpOnly`, y producción se niega a arrancar con una configuración insegura de proxy, host o archivos multimedia. El build web falla si los diagnósticos exclusivos de pruebas llegan al bundle de producción.

## Stack tecnológico

| Área | Tecnología |
| --- | --- |
| Web | Next.js 16 (Pages Router), React 19, TypeScript, CSS Modules |
| Visualización 3D | CesiumJS, Cesium ion (terreno e imágenes), WebGL |
| Mapa topográfico | Renderizado con MapLibre GL JS, cartografía Maptoolkit Hiking, datos de terreno de Mapterhorn |
| API y área editorial | Python 3.13, Django 6, Django REST Framework, GeoDjango |
| Datos | PostgreSQL 18, PostGIS |
| Archivos multimedia | Cloudflare R2, Pillow |
| Infraestructura | Railway, Docker, GitHub Actions |
| Calidad | Vitest, Playwright, pytest, Ruff, ESLint, Prettier |

## Estructura del repositorio

```text
serendipeak/
├── apps/
│   └── web/             # App Next.js, escena de Cesium, UI y pruebas de navegador
├── services/
│   ├── api/             # API Django, lógica de dominio, Studio y migraciones
│   ├── backup/          # Contenedor del respaldo programado de PostgreSQL
│   └── offsite-backup/  # Copia externa programada de archivos multimedia y volcados
├── contracts/
│   └── v1/              # Fixtures congeladas del contrato de la API
├── docs/
│   ├── engineering/     # Referencia para desarrolladores
│   ├── media/           # Capturas de pantalla del README
│   ├── brand/           # Logotipos para documentos y vista previa social
│   └── deployment.md    # Runbook de producción
├── scripts/             # Verificación de contratos y API, comandos de desarrollo y catálogo
└── docker-compose.yml   # PostgreSQL/PostGIS local
```

## Desarrollo local

**Requisitos:** Node.js 24 (`.nvmrc`), Python 3.13, [uv](https://docs.astral.sh/uv/), Docker con Compose, y GDAL/GEOS para GeoDjango. En macOS, instala GDAL con Homebrew (`brew install gdal`).

Crea el entorno local e inicia PostGIS:

```bash
cp .env.example .env
docker compose up -d --wait
```

En `.env`, define una `PREVIEW_SIGNING_KEY` exclusiva para desarrollo (de al menos 32 caracteres y distinta de `DJANGO_SECRET_KEY`) y, si tu sistema no encuentra GDAL y GEOS, las variables `GDAL_LIBRARY_PATH` y `GEOS_LIBRARY_PATH` que allí se indican. Nunca uses credenciales de producción en los archivos de entorno locales.

Inicia la API:

```bash
cd services/api
uv sync --locked
uv run --env-file ../../.env python manage.py migrate
uv run --env-file ../../.env python manage.py runserver
```

En una segunda terminal, crea `apps/web/.env.local`:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_CESIUM_ION_TOKEN=your-development-ion-token
```

Luego ejecuta la aplicación web:

```bash
cd apps/web
npm ci
npm run dev
```

Abre `http://localhost:3000` (usa `localhost`, no `127.0.0.1`, para que coincida con el origen CORS de la API). La API escucha en `http://localhost:8000`. Sin un token de Cesium ion la página se renderiza igualmente, pero el globo 3D informa que no está disponible.

Desde la raíz del repositorio, los comandos del entorno local son:

| Comando | Comportamiento |
| ------- | -------------- |
| `npm run dev:start` | PostGIS compartido + API/web (con comprobación de readiness) |
| `npm run dev:restart` | Asegura PostGIS compartido y reinicia API/web |
| `npm run dev:stop` | Detiene API/web; deja PostGIS en marcha |
| `npm run dev:stop:all` | Detiene API/web y PostGIS (los volúmenes se conservan) |
| `npm run infra:start` / `infra:stop` / `infra:status` | Gestiona solo el PostGIS compartido |
| `npm run dev:reset` | Borra el volumen compartido de PostGIS (pide confirmación; usa `--yes` solo a propósito) |

PostGIS es el proyecto Compose `serendipeak-v2` en `127.0.0.1:5434`, volumen `serendipeak-v2_db-data`, compartido por todos los Git worktrees. La [referencia de desarrollo](docs/engineering/developer-reference.md#database) detalla la identidad, los volúmenes legacy y los límites del esquema entre ramas.

**Disponibilidad del catálogo.** El catálogo editable, la base de datos de producción y las fotografías originales no forman parte de este repositorio de forma intencional, así que una base de datos nueva no tiene montañas publicadas. Las pruebas automatizadas usan sus propias fixtures y stubs. Para explorar el producto localmente, crea un editor con `manage.py create_editor <username>`, inicia sesión en el Studio en `http://localhost:8000/studio/` y agrega y publica una montaña, o carga un snapshot del catálogo que tú proporciones. Consulta los comandos de gestión en la [referencia para desarrolladores](docs/engineering/developer-reference.md#catalog-snapshot).

## Pruebas y calidad

Verificaciones de la web, desde `apps/web`:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check:production-gate
npm run test:ssr
npm run test:nogl
```

Durante el trabajo, ejecuta las pruebas específicas del código que modificas. Cuando cambies un componente o contrato compartido del frontend (encabezado, layout, marca, navegación, tokens), ejecuta también las pruebas que lo consumen indirectamente, como las de páginas y layouts que comprueban su marcado. El lint y la verificación de tipos no reemplazan a las pruebas.

Los proyectos `ssr` y `nogl` de Playwright suponen un build de producción: `npm run test:ssr` y `npm run test:nogl` hacen primero el build, y este incrusta los valores `NEXT_PUBLIC_*`, por lo que un `.env.local` local con un token de ion también rompe los escenarios `stageFailure`, que esperan que no haya ninguno. Si se ejecutan contra `next dev`, informan fallos que producción no tiene, porque allí los estilos y los cambios de ruta se asientan más tarde.

**Pruebas smoke de WebGL (opcionales, locales).** Una suite de Playwright maneja el Viewer real de Cesium en Chromium. Cubre el arranque del Viewer en la cámara canónica, la reutilización y el desmontaje entre rutas, el clic frente al arrastre sobre los marcadores del atlas, los filtros del atlas y el encuadre geográfico, el mapa topográfico del atlas, los marcadores de montañas cercanas, la visibilidad de los marcadores, el zoom y Restablecer, los tooltips de los controles y la guía de navegación, las unidades métricas e imperiales, el mapa topográfico y sus herramientas, Información del punto y su menú contextual en 3D, el recorrido de ida y vuelta del Camera Editor y la disposición del marcador de cumbre. Nunca se ejecuta en CI y no condiciona ni la integración ni el despliegue.

```bash
npm run test:webgl        # development server: only the @lifecycle scenarios, under React Strict Mode
npm run test:webgl:prod   # production build: the whole smoke suite
```

Ambos comandos copian los assets de Cesium, inician la API stub y un servidor web dedicado, y usan un solo worker con un límite de 90 segundos por prueba. Las pruebas fallidas conservan una traza de Playwright en `apps/web/test-results`. Define `STUB_API_PORT` si el puerto 8099 está ocupado. Como el renderizado es real, ejecútalas en un equipo que no entre en suspensión. Ante cambios sustanciales en Cesium, la interacción de cámara, el terreno, las imágenes o los marcadores de cumbre, verifica además el resultado a mano en un dispositivo real.

Verificaciones de la API, desde `services/api` con PostGIS local en ejecución:

```bash
uv run ruff format --check .
uv run ruff check .
uv run --env-file ../../.env pytest
```

La cobertura usa esas mismas suites de Vitest y pytest y escribe un reporte ignorado por Git. Desde la raíz del repositorio, con PostGIS en ejecución para la mitad de la API:

```bash
npm run test:cov:web
npm run test:cov:api
npm run test:cov
```

`npm test` y `pytest` no escriben un reporte. Playwright queda aparte, así que las suites de SSR, sin WebGL y de WebGL no entran en estas cifras. Qué se mide, cómo leer los dos reporteros y dónde CI conserva los reportes está en la [referencia para desarrolladores](docs/engineering/developer-reference.md#test-coverage).

Verificación del contrato congelado, desde la raíz del repositorio:

```bash
npm ci
npm run contracts:verify
```

Las pruebas de la API se ejecutan contra una base de datos PostGIS real en lugar de mocks. **CI** (GitHub Actions, en pull requests y pushes a `main`) ejecuta verificaciones de mensajes de commit, del contrato congelado, de la API, de la web (lint, verificación de tipos, pruebas unitarias con cobertura, build de producción y su gate, pruebas de navegador de SSR y sin WebGL) y de los scripts. La cobertura se recoge en esos jobs existentes de API y web, se resume en el job y se conserva 7 días. Un reporte exitoso también se envía a [Codecov](https://app.codecov.io/gh/camilasabino/serendipeak) para el historial y el comentario del pull request. No se exige ningún porcentaje, el enrutado por rutas no cambia, y Codecov no condiciona la integración. La cobertura con WebGL real se limita a las pruebas smoke locales y opcionales descritas arriba. Los commits siguen [Conventional Commits](https://www.conventionalcommits.org/) mediante Husky y commitlint.

## Despliegue

La aplicación web y la API se ejecutan como servicios separados basados en Docker en Railway, con PostgreSQL/PostGIS y una tarea programada de respaldo de la base de datos como servicios adicionales. Cloudflare R2 sirve las fotografías públicas optimizadas, conserva los originales en un bucket privado y aloja los volcados de la base de datos. La copia externa en Backblaze B2 tiene su propia tarea y su runbook; esa tarea todavía no está desplegada en producción.

Consulta [docs/deployment.md](docs/deployment.md) para ver la configuración, las verificaciones de estado, el monitoreo, los respaldos, las pruebas smoke (incluidas las comprobaciones de sitemap y redirecciones) y los procedimientos de recuperación.

## Documentación

| Documento | Contenido |
| --- | --- |
| [docs/engineering/developer-reference.md](docs/engineering/developer-reference.md) | Variables de entorno, comportamiento de la API, Studio, archivos de fotografías, snapshots del catálogo y scripts web |
| [docs/deployment.md](docs/deployment.md) | Runbook de producción |
| [docs/media/README.md](docs/media/README.md) | Cómo se producen las capturas de pantalla del README, las imágenes para enlaces compartidos y la vista previa social |

## Datos y atribución

SerendiPeak combina descripciones editoriales de montañas y geografía con terreno, imágenes, fotografías y referencias geográficas de terceros. La autoría, la fuente y la licencia de las fotografías se muestran en el producto, y el terreno y las imágenes de Cesium siguen sujetos a las condiciones y los requisitos de atribución de sus proveedores. El material de terceros no está cubierto por la licencia del repositorio y conserva sus propias condiciones; las capturas de pantalla y la vista previa social llevan los créditos indicados en [docs/media/README.md](docs/media/README.md#credits-and-rights).

### Proveedor del mapa topográfico

Los mapas topográficos, en las páginas de las montañas y en el Atlas, se dibujan con MapLibre GL JS a partir del estilo Community **Hiking** de [Maptoolkit](https://www.maptoolkit.org/outdoor) (`https://styles.maptoolkit.org/hiking-en.json`, o `hiking-es.json` en las páginas en español), cargado tal como se publica, con el sombreado y el terreno para el relieve que el estilo toma de [Mapterhorn](https://mapterhorn.com/attribution). Los dos archivos se diferencian solo en la propiedad de nombre que leen sus etiquetas de lugares (`name_en` o `name_es`, con el nombre local como alternativa donde el proveedor no tiene traducción), de modo que un cambio de idioma reemplaza el estilo por diferencia sobre el mismo mapa y conserva su cámara, sus teselas y sus capas superpuestas. El sitio no traduce el texto del proveedor: los nombres de las entradas de la leyenda salen del texto en español que el sitio mantiene para ellas, mientras que los créditos, el texto de atribución de Cesium y los lugares sin nombre en español del proveedor quedan como los publica. No requiere clave ni cuenta. El navegador lo obtiene de `styles.maptoolkit.org`, `tiles.maptoolkit.org`, `icons.maptoolkit.org`, `fonts.maptoolkit.org` y `tiles.mapterhorn.com`, los únicos orígenes que la Content Security Policy en modo report-only agrega para él; el worker de MapLibre se sirve desde el propio origen del sitio, por lo que `worker-src 'self' blob:` ya lo cubre. Nada se redirige a través de un proxy ni se replica; aparte del manejo normal del navegador, lo único que se conserva son los píxeles decodificados de hasta cuatro teselas de elevación en memoria, durante la visita en curso. Información del punto en 3D lee la altitud de las mismas teselas en `tiles.mapterhorn.com`; allí no se usa nada más de esta cadena de proveedores.

Las [condiciones de Maptoolkit](https://www.maptoolkit.org/tos) fijan los requisitos que el sitio debe seguir cumpliendo:

- **Elegibilidad.** La Community License es para uso profesional por parte de un proyecto no comercial, académico o sin fines de lucro, de un proyecto de código abierto OSI que no se explote como servicio comercial, o de una organización comercial con menos de 1 000 000 € de ingresos anuales consolidados y menos de 10 empleados a tiempo completo; cualquier organización mayor necesita una Enterprise License. SerendiPeak no es de código abierto y puede generar ingresos más adelante, por lo que se apoya en la categoría de organizaciones pequeñas. No se ha confirmado con Maptoolkit si una persona que desarrolla de forma independiente reúne los requisitos de esa categoría. La vista Topo ya está publicada, así que esta sigue siendo una cuestión abierta que hay que resolver con Maptoolkit.
- **Atribución.** El logotipo de Maptoolkit y la línea expandida `© Maptoolkit © OpenStreetMap`, con ambos enlaces, deben permanecer visibles en la parte inferior del mapa en cualquier ancho, sin contraerse ni quedar cubiertos. El mapa usa el control de atribución de MapLibre con `compact: false`, agrega `© Mapterhorn` y el control del logotipo del propio Maptoolkit.
- **Sin uso estático ni offline.** No se permiten mapas impresos, PDF exportados, capturas de pantalla en documentos estáticos, conjuntos de teselas offline, descargas masivas, scraping, réplicas ni redistribución. El sitio no genera imágenes de mapas.
- **Consultas de altitud del terreno.** Información del punto, tanto en 3D como en el mapa, pide directamente al servidor de teselas de Mapterhorn una tesela de zoom 12 por cada lugar seleccionado, para obtener una altitud aproximada del suelo. Se trata del conjunto de datos propio de Mapterhorn, no del servicio de Maptoolkit; sus preguntas frecuentes permiten el uso comercial del endpoint, el almacenamiento en caché y el almacenamiento offline, y todas las fuentes que agrega solo piden atribución, que se da con el crédito visible `© Mapterhorn`; en el mapa forma parte de la atribución del mapa, y la escena 3D lo agrega a los créditos de Cesium mientras hay un lugar marcado. Las preguntas frecuentes de Mapterhorn señalan ese enlace a su lista de fuentes como la forma de acreditarlas y no piden un crédito junto a cada valor, así que la sección de altitud no lleva ninguno; su propio crédito nunca se muestra dentro de la tarjeta, y el de la vista permanece visible a su lado. La altitud nunca se obtiene a partir de las teselas cartográficas de Maptoolkit, y no se usa la Elevation API de pago de Maptoolkit.
- **No apto para navegación.** No se permite el uso para navegación, cálculo de rutas ni fines críticos para la seguridad; el mapa sirve únicamente para orientarse.
- **Sin garantías de servicio (best effort).** El servicio no tiene SLA, aplica límites de frecuencia (más altos para un Referer registrado gratuitamente), puede cambiar sus endpoints y condiciones, y puede discontinuarse con un preaviso de 90 días.

Las fichas y las fotografías de las montañas residen en la base de datos de producción y en el almacenamiento de objetos, no en el árbol de código fuente, y los archivos de imagen originales no forman parte de este repositorio.

## Estado

Disponible en [serendipeak.com](https://serendipeak.com) y con mantenimiento activo. Las funcionalidades, los datos y las interfaces internas pueden evolucionar.

## Licencia

Todos los derechos reservados. No se concede ninguna licencia de código abierto para su reutilización o redistribución.
