<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/pass.svg" />
    <img src="docs/brand/pass-ink.svg" alt="SerendiPeak" width="120" />
  </picture>
</p>

<h1 align="center">SerendiPeak</h1>

<p align="center">
  <strong>English</strong> · <a href="README.es.md">Español</a>
</p>

<p align="center">
  <strong>A world of mountains to explore.</strong>
</p>

<p align="center">
  SerendiPeak is a mountain discovery and exploration experience. Explore the world's mountains through interactive 3D terrain, topographic maps, curated geography and real photography, with one featured mountain every day.
</p>

<p align="center">
  <a href="https://serendipeak.com"><strong>Explore SerendiPeak →</strong></a>
</p>

<p align="center">
  <a href="https://github.com/camilasabino/serendipeak/actions/workflows/ci.yml?query=branch%3Amain"><img alt="CI" src="https://github.com/camilasabino/serendipeak/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <a href="https://app.codecov.io/gh/camilasabino/serendipeak"><img alt="Global coverage" src="https://codecov.io/gh/camilasabino/serendipeak/branch/main/graph/badge.svg" /></a>
</p>

<p align="center">
  <a href="https://app.codecov.io/gh/camilasabino/serendipeak/flags"><img alt="API coverage" src="https://img.shields.io/codecov/c/github/camilasabino/serendipeak/main?flag=api&label=API" /></a>
  <a href="https://app.codecov.io/gh/camilasabino/serendipeak/flags"><img alt="Web coverage" src="https://img.shields.io/codecov/c/github/camilasabino/serendipeak/main?flag=web&label=Web" /></a>
</p>

![The SerendiPeak Atlas: a 3D globe with mountain markers and the 3D / Topo switch, beside a panel with filter and sort controls and the list of continents](docs/media/atlas.en.webp)

## What it does

Every day the site features one mountain from a curated catalog, inviting visitors to explore the landscape and learn about the place behind it.

- **Discover today's mountain.** A daily selection, chosen per UTC date, shared by every visitor and kept across restarts.
- **Revisit past discoveries.** Every mountain of the day is kept for good in a chronological archive at [/discoveries](https://serendipeak.com/discoveries), grouped by month and linked to each mountain's page.
- **Explore another.** One button on today's page and every mountain page travels to a randomly chosen mountain. Search, the Atlas and nearby mountains lead to specific ones.
- **Browse the Atlas.** Every published mountain at [/atlas](https://serendipeak.com/atlas), on a 3D globe or, with the **3D / Topo** switch, on a topographic map that counts together mountains too close to tell apart. Browse by continent, mountain range and subrange, filter by country, elevation band or range, and sort by name or elevation. The list, globe and map show the same set; choosing a continent, country or range also frames it, and the map keeps your view while you visit a mountain and come back.
- **Search by name.** Find a mountain from any page, ignoring case and accents. Search is keyboard operable and announces its results.
- **Explore the terrain in 3D.** A CesiumJS scene opens on a viewpoint curated for each mountain, with zoom, reset, fullscreen, compass, scale bar and a 360° orbit around the summit. Markers can be hidden, **How to navigate** explains mouse, touch and the controls, and visitors who prefer reduced motion get direct moves instead of animated flights.
- **Read the topography.** The **3D / Topo** switch swaps the terrain for an interactive map centred on the summit, with contour lines, shaded relief, glaciers, mapped features and a legend. **View surroundings** frames the summit with the nearby peaks that usefully fit, when there are any. The choice follows you between mountains and the Atlas, where the 3D view is a globe; a fresh visit starts in 3D.
- **Inspect a point.** **Point info**, on a mountain's terrain or map, gives the WGS 84 coordinates of a place, with a copy button, and an approximate terrain elevation from Mapterhorn, which is an estimate and not the mountain's published elevation. A right-click offers **Point info here** and **Copy coordinates**.
- **Measure distance.** On a mountain's topographic map, **Measure distance** adds up the straight lines between the points you place. It is for geographic orientation only: the total is not a walking or trail distance, nothing snaps to paths, and SerendiPeak offers no routes, navigation, GPX files or saved tracks. Do not rely on it to find your way in the field.
- **Follow nearby mountains.** A mountain page ends with up to three other mountains within 1,000 km of the summit, nearest first, with approximate straight-line distances. The same neighbours are marked on the 3D scene and the topographic map, pointed to when they are out of view, so one mountain leads to the next.
- **Make room for the view.** On wide screens the mountain details or the Atlas panel can be collapsed, the mountain details can also be widened for reading, and the stage goes fullscreen.
- **Choose your units.** Switch between metric and imperial from the header; elevations, markers, scale bars and the Atlas elevation bands follow, and the choice is remembered in the browser.
- **Understand the geography.** See elevation, coordinates, continent, countries, and the mountain's region hierarchy, with a short summary and, where one is written, a longer description that expands in place.
- **See the mountain beyond the map.** View a real photograph with its author, license, and source.
- **Share a place.** Each mountain has a permanent URL such as [Aconcagua](https://serendipeak.com/mountains/aconcagua). If a mountain's slug changes, its former address redirects permanently to the new one. Pages carry canonical URLs and social preview metadata, and a share control uses the native share sheet or copies the link.

![SerendiPeak’s page of the day for Cerro El Plata: its 3D terrain with the name and elevation over it, beside a panel with a photograph, a summary and a true-scale profile](docs/media/today.en.webp)

![SerendiPeak page for K2: a 3D terrain scene of the mountain with markers for other mountains and the 3D / Topo switch, beside a panel with its elevation, range, countries and photograph](docs/media/mountain-view.en.webp)

![Point info on the K2 terrain: the WGS 84 coordinates and approximate terrain elevation of a selected point, with a copy button](docs/media/point-info.en.webp)

![SerendiPeak page for Aconcagua with the details panel widened: the 3D terrain of the summit beside its photograph, profile, summary and description](docs/media/mountain-view-details.en.webp)

The public experience is open without an account and adapts to small screens:

<p align="center">
  <img src="docs/media/mountain-view-mobile.en.webp" alt="SerendiPeak on a phone: the 3D scene of the Matterhorn with its controls and 3D / Topo switch, above the mountain’s name, elevation and countries" width="260" />
  <img src="docs/media/atlas-mobile.en.webp" alt="The SerendiPeak Atlas on a phone: the globe with mountain markers above the introduction to the Atlas" width="260" />
</p>

<sub>Screenshot credits. Terrain: Cesium World Terrain (data available from the U.S. Geological Survey, © CGIAR-CSI, produced using Copernicus data and information funded by the European Union - EU-DEM layers, data available from Land Information New Zealand, data available from data.gov.uk, data courtesy Geoscience Australia). Imagery: Cesium World Imagery (© 2026 Microsoft Corporation, © Mapbox, © Maxar, ©CNES (2026) Distribution Airbus DS, Earthstar Geographics SIO), both streamed through Cesium ion. Photographs: K2 by Zacharie Grossen, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0); Aconcagua by Jorge Díaz, [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0); Cerro El Plata, "The Andes from Mendoza" by Steve Peck, [CC BY 2.0](https://creativecommons.org/licenses/by/2.0). Relief drawings, profiles and Point info elevation: [Mapterhorn](https://mapterhorn.com/attribution). Credits and terms in [docs/media/README.md](docs/media/README.md#credits-and-rights).</sub>

## Editorial workflow

Behind the public site is an authenticated editorial workspace, the **Studio**, built with Django. Editors maintain mountain records and the region taxonomy, curate photographs, preview drafts, and adjust a mountain's saved viewpoint in a visual **Camera Editor**. The editor renders the same 3D scene as the public site; saving a camera goes through an Editor-only confirmation in the Studio. Publication is separate from drafting, so unpublished changes never appear on the public site. The [developer reference](docs/engineering/developer-reference.md#editorial-studio) documents the Studio and the camera flow.

## Architecture

```mermaid
flowchart LR
    Visitor["Visitor"] --> Web["Next.js + React<br/>public experience"]
    Editor["Editor"] --> Studio

    subgraph Django["Django service"]
        API["REST API<br/>catalog and daily discovery"]
        Studio["Studio<br/>authenticated editorial UI"]
    end

    Web -->|"REST over HTTPS"| API
    Web -->|"3D terrain and imagery"| Ion["Cesium ion"]
    Web -->|"map style, tiles"| Maptoolkit["Maptoolkit Hiking<br/>cartography"]
    Web -->|"relief terrain,<br/>point elevation"| Mapterhorn["Mapterhorn<br/>terrain data"]
    Web -->|"photo renditions"| R2["Cloudflare R2<br/>public renditions<br/>private originals"]
    Studio -.->|"camera editor,<br/>draft preview"| Web
    Studio -->|"uploads"| R2

    API --> PG[("PostgreSQL + PostGIS")]
    Studio --> PG
    Backup["Scheduled backup job"] --> PG
    Backup --> R2Backup["Cloudflare R2<br/>private backups"]
    Offsite["Offsite job<br/>(not deployed)"] --> R2
    Offsite --> R2Backup
    Offsite --> B2["Backblaze B2<br/>independent copy"]
```

- **Catalog and discovery.** PostgreSQL/PostGIS is the source of truth. The daily mountain is a deterministic function of the UTC date and is persisted, so every visitor gets the same answer.
- **Geographic data.** PostGIS stores summit locations; continents, countries and a region hierarchy of any depth are first-class data.
- **Photograph delivery.** The Studio stores each upload as a private original plus public renditions. The public API only derives URLs from stored keys and makes no outbound requests.
- **Two renderers.** The 3D globe and terrain are CesiumJS with terrain and imagery from Cesium ion. The topographic maps, on mountain pages and in the Atlas, are MapLibre GL JS drawing the Maptoolkit Hiking style, with relief terrain from Mapterhorn. Neither renderer knows about the other: the stage chooses which one the visitor sees.
- **One Atlas, two views.** The list, the globe and the topographic Atlas share one filter state and one set of matches. The map keeps its own camera while the visitor is elsewhere, and groups close markers itself.
- **3D scene lifecycle.** Navigating between pages reuses one Cesium viewer instead of recreating its WebGL context, and switching to Topo keeps it mounted, hidden and inert, so its camera is intact on return.
- **Map lifecycle.** The map code is fetched on first use, and a map exists only while Topo is shown. A provider failure shows its own notice and leaves the 3D view usable. Only `apps/web/src/topo/maplibre/` imports MapLibre, behind the small `TopoMapScene` and `AtlasMapScene` ports.
- **Shared point inspection.** Point info's state, formatting, elevation lookup, card and context menu know neither renderer, so a place reads alike in 3D and on the map.
- **Publishing.** Drafts are invisible to the public API. Draft previews use signed, time-limited, single-mountain tokens.
- **Search engines.** The web app serves a dynamic `sitemap.xml` and `robots.txt` built from the public mountain index, so only published mountains are listed. With Spanish public, each public page and each translated mountain is listed in both languages with `hreflang` alternates, and every page names its own language's address as canonical.
- **Operations.** Web and API run as separate Docker images on Railway. A scheduled service dumps the database to private storage. A second job, defined in the repository with its own image and runbook, copies the media and dumps to another provider; no such service is deployed in production yet.

### Engineering decisions

- **Ports and adapters in the backend.** `catalog` and `discovery` hold entities, use cases and pure rules, and import no Django, DRF or database code. Persistence, HTTP and CLI are adapters, and architecture tests fail when an import crosses the boundary. Details in the [developer reference](docs/engineering/developer-reference.md).
- **Invariants live in the database.** Constraints, `PROTECT` foreign keys and triggers guard what must never break: immutable daily discoveries, acyclic and immutable regions, and photograph keys tied to their checksum.
- **Idempotent daily discovery.** The first request of a UTC date inserts with `ON CONFLICT DO NOTHING` and re-reads the stored row, so concurrent requests converge without locks or retries. Stored days are permanent, and the archive pages through them by date cursor.
- **Immutable media.** Photographs are content-addressed by SHA-256 and served with long-lived immutable caching; changing a rendition parameter means a new rendition version, never overwritten bytes.
- **Contract-first API.** The response shapes of the original implementation are kept as frozen fixtures in `contracts/v1/`, checked byte for byte, and the API tests compare every response against them.
- **Hardened by default.** Studio access is deny-by-default and role-based, sign-in is throttled, cookies are scoped and `HttpOnly`, and production refuses to start with unsafe proxy, host or media settings. The web build fails if test-only diagnostics reach the production bundle.

## Tech stack

| Area | Technology |
| --- | --- |
| Web | Next.js 16 (Pages Router), React 19, TypeScript, CSS Modules |
| 3D visualization | CesiumJS, Cesium ion (terrain and imagery), WebGL |
| Topographic map | MapLibre GL JS rendering, Maptoolkit Hiking cartography, Mapterhorn terrain data |
| API and editorial | Python 3.13, Django 6, Django REST Framework, GeoDjango |
| Data | PostgreSQL 18, PostGIS |
| Media | Cloudflare R2, Pillow |
| Infrastructure | Railway, Docker, GitHub Actions |
| Quality | Vitest, Playwright, pytest, Ruff, ESLint, Prettier |

## Repository structure

```text
serendipeak/
├── apps/
│   └── web/             # Next.js app, Cesium scene, UI and browser tests
├── services/
│   ├── api/             # Django API, domain logic, Studio and migrations
│   ├── backup/          # Scheduled PostgreSQL backup container
│   └── offsite-backup/  # Scheduled offsite copy of media and database dumps
├── contracts/
│   └── v1/              # Frozen API contract fixtures
├── docs/
│   ├── engineering/     # Developer reference
│   ├── media/           # README screenshots
│   ├── brand/           # Logo files for documents and social preview
│   └── deployment.md    # Production runbook
├── scripts/             # Contract and API checks, dev and catalog refresh commands
└── docker-compose.yml   # Local PostgreSQL/PostGIS
```

## Local development

**Requirements:** Node.js 24 (`.nvmrc`), Python 3.13, [uv](https://docs.astral.sh/uv/), Docker with Compose, and GDAL/GEOS for GeoDjango. On macOS, install GDAL with Homebrew (`brew install gdal`).

Create the local environment and start PostGIS:

```bash
cp .env.example .env
docker compose up -d --wait
```

In `.env`, set a development-only `PREVIEW_SIGNING_KEY` (at least 32 characters, different from `DJANGO_SECRET_KEY`) and, if your system cannot find GDAL and GEOS, the `GDAL_LIBRARY_PATH` and `GEOS_LIBRARY_PATH` overrides listed there. Never use production credentials in local environment files.

Start the API:

```bash
cd services/api
uv sync --locked
uv run --env-file ../../.env python manage.py migrate
uv run --env-file ../../.env python manage.py runserver
```

In a second terminal, create `apps/web/.env.local`:

```dotenv
NEXT_PUBLIC_API_BASE_URL=http://localhost:8000
NEXT_PUBLIC_CESIUM_ION_TOKEN=your-development-ion-token
```

Then run the web app:

```bash
cd apps/web
npm ci
npm run dev
```

Open `http://localhost:3000` (use `localhost`, not `127.0.0.1`, to match the API's CORS origin). The API listens on `http://localhost:8000`. Without a Cesium ion token the page still renders, but the 3D globe reports that it is unavailable.

From the repository root, local lifecycle commands are:

| Command | Behaviour |
| ------- | --------- |
| `npm run dev:start` | Shared PostGIS + API/web (readiness checked) |
| `npm run dev:restart` | Ensure shared PostGIS, then restart API/web |
| `npm run dev:stop` | Stop API/web; leave PostGIS running |
| `npm run dev:stop:all` | Stop API/web and PostGIS (volumes kept) |
| `npm run infra:start` / `infra:stop` / `infra:status` | Manage shared PostGIS alone |
| `npm run dev:reset` | Wipe the shared PostGIS volume (asks for confirmation; use `--yes` only deliberately) |

PostGIS is Compose project `serendipeak-v2` on `127.0.0.1:5434`, volume `serendipeak-v2_db-data`, shared by every Git worktree. See the [developer reference](docs/engineering/developer-reference.md#database) for identity, legacy volumes and branch-schema limits.

**Catalog availability.** The editable catalog, production database and original photographs are intentionally not part of this repository, so a fresh database has no published mountains. Automated tests use their own fixtures and stubs. To explore the product locally, create an editor with `manage.py create_editor <username>`, sign in to the Studio at `http://localhost:8000/studio/`, and add and publish a mountain, or load a catalog snapshot you supply. See the [developer reference](docs/engineering/developer-reference.md#catalog-snapshot) for the management commands.

## Testing and quality

Web checks, from `apps/web`:

```bash
npm run lint
npm run typecheck
npm test
npm run build
npm run check:production-gate
npm run test:ssr
npm run test:nogl
```

While working, run the focused specs for the code you touch. When you change a shared frontend component or contract (header, layout, brand, navigation, tokens), also run the specs that consume it indirectly, such as page and layout specs that assert on its markup. Lint and type checking do not replace tests.

The `ssr` and `nogl` Playwright projects assume a production build: `npm run test:ssr` and `npm run test:nogl` build first, and the build inlines `NEXT_PUBLIC_*` values, so a local `.env.local` with an ion token also breaks the `stageFailure` scenarios, which expect none. Pointing them at `next dev` reports failures that production does not have, because styles and route changes settle later there.

**WebGL smoke tests (optional).** A Playwright suite drives the real Cesium Viewer in Chromium. It covers the Viewer boot on the canonical camera, reuse and teardown across routes, atlas marker click versus drag, atlas filters and geographic framing, the atlas topographic map, nearby-mountain markers, marker visibility, zoom and Reset, control tooltips and the navigation guide, metric and imperial units, the topographic map and its tools, Point info and its context menu in 3D, the Camera Editor round trip and the summit marker layout. CI does not run it. The manual `WebGL` workflow (`.github/workflows/webgl.yml`) runs it on GitHub-hosted runners with software rendering, and gates neither merging nor deployment.

```bash
npm run test:webgl        # development server: only the @lifecycle scenarios, under React Strict Mode
npm run test:webgl:prod   # production build: the whole smoke suite
npm run test:webgl:live   # only the @live scenarios, against the real map providers
```

All three commands copy the Cesium assets, start the stub API and a dedicated web server, and use one worker with a 90-second limit per test. Failed tests keep a Playwright trace under `apps/web/test-results`. Set `STUB_API_PORT` if port 8099 is taken. Every external provider is mocked and no other host resolves; `@live` scenarios are the exception and run only through `test:webgl:live`, never in CI. Because rendering is real, run them on a machine that stays awake. For substantial changes to Cesium, camera interaction, terrain, imagery or summit markers, also check the result by hand on a real device.

API checks, from `services/api` with local PostGIS running:

```bash
uv run ruff format --check .
uv run ruff check .
uv run --env-file ../../.env pytest
```

Coverage uses those same Vitest and pytest suites and writes a gitignored report. From the repository root, with PostGIS running for the API half:

```bash
npm run test:cov:web
npm run test:cov:api
npm run test:cov
```

`npm test` and `pytest` do not write a report. Playwright stays separate, so the SSR, no-WebGL and WebGL suites are not part of these numbers. What is measured, how to read the two reporters, and where CI keeps the reports is in the [developer reference](docs/engineering/developer-reference.md#test-coverage).

Frozen contract check, from the repository root:

```bash
npm ci
npm run contracts:verify
```

API tests run against a real PostGIS database rather than mocks. **CI** (GitHub Actions, on pull requests and pushes to `main`) runs commit-message, frozen-contract, API, web (lint, type check, unit tests with coverage, production build and gate, SSR and no-WebGL browser tests) and script checks. Coverage is collected in those existing API and web jobs, summarized on the job and kept for 7 days, including after a failed assertion when the report was written; a passing suite with no report fails the job. A successful report is also uploaded to [Codecov](https://app.codecov.io/gh/camilasabino/serendipeak) for history and the pull request comment. No percentage is required, path routing is unchanged, and Codecov does not gate merging. Real-WebGL coverage is limited to the optional smoke tests above. Commits follow [Conventional Commits](https://www.conventionalcommits.org/) through Husky and commitlint.

## Deployment

The web app and the API run as separate Docker-based services on Railway, with PostgreSQL/PostGIS and a scheduled database backup job as further services. Cloudflare R2 serves the optimized public photographs, keeps originals in a private bucket and holds the database dumps. The offsite copy at Backblaze B2 has its own job and runbook; that job is not deployed in production yet.

See [docs/deployment.md](docs/deployment.md) for configuration, health checks, monitoring, backups, smoke tests (including sitemap and redirect checks) and recovery procedures.

## Documentation

| Document | Contents |
| --- | --- |
| [docs/engineering/developer-reference.md](docs/engineering/developer-reference.md) | Environment variables, API behavior, Studio, photograph media, catalog snapshots and web scripts |
| [docs/deployment.md](docs/deployment.md) | Production runbook |
| [docs/media/README.md](docs/media/README.md) | How the README screenshots, the link preview images and the social preview are produced |

## Data and attribution

SerendiPeak combines editorial mountain descriptions and geography with third-party terrain, imagery, photographs and geographic references. Photograph authorship, source and license details are shown in the product, and Cesium terrain and imagery remain subject to their providers' terms and attribution requirements. Third-party material is not covered by the repository license and keeps its own terms; the screenshots and the social preview carry the credits listed in [docs/media/README.md](docs/media/README.md#credits-and-rights).

### Topographic map provider

The topographic maps, on mountain pages and in the Atlas, are drawn with MapLibre GL JS from the [Maptoolkit](https://www.maptoolkit.org/outdoor) Community **Hiking** style (`https://styles.maptoolkit.org/hiking-en.json`, or `hiking-es.json` on the Spanish pages), loaded as published, with the hillshading and relief terrain the style draws from [Mapterhorn](https://mapterhorn.com/attribution). The two files differ only in the name property their place labels read (`name_en` or `name_es`, falling back to the local name where the provider has no translation), so a language change swaps the style by difference on the same map and keeps its camera, tiles and overlays. Provider-owned text is not translated by the site: the legend's entry names come from the Spanish wording the site keeps for them, while the credits, the Cesium attribution text and any place the provider has no Spanish name for stay as the provider publishes them. It needs no key or account. The browser fetches it from `styles.maptoolkit.org`, `tiles.maptoolkit.org`, `icons.maptoolkit.org`, `fonts.maptoolkit.org` and `tiles.mapterhorn.com`, the only origins the report-only Content Security Policy adds for it; MapLibre's worker is served from the site's own origin, so `worker-src 'self' blob:` already covers it. Nothing is proxied or mirrored; apart from the browser's normal handling, the only thing kept is the decoded pixels of up to four elevation tiles in memory, for the current visit. Point info in 3D reads its elevation from the same tiles at `tiles.mapterhorn.com`; nothing else of this provider chain is used there.

The [Maptoolkit terms](https://www.maptoolkit.org/tos) set the conditions the site must keep meeting:

- **Eligibility.** The Community License is for professional use by a non-commercial, academic or non-profit project, an OSI open-source project not run as a commercial service, or a commercial organisation with under €1,000,000 consolidated annual revenue and fewer than 10 full-time employees; anything larger needs an Enterprise License. SerendiPeak is not open source and may add revenue later, so it relies on the small-organisation tier. Whether an independent developer qualifies under that tier has not been confirmed with Maptoolkit. The Topo view is already live, so this stays an open question to settle with Maptoolkit.
- **Attribution.** The Maptoolkit logo and the expanded `© Maptoolkit © OpenStreetMap` line with both links must stay visible at the bottom of the map at every width, never collapsed or covered. The map uses MapLibre's attribution control with `compact: false`, adds `© Mapterhorn`, and Maptoolkit's own logo control.
- **No static or offline use.** No printed maps, exported PDFs, screenshots in static documents, offline tile sets, bulk downloads, scraping, mirroring or redistribution. The site generates no map images.
- **Terrain elevation lookups.** Point info, in 3D as on the map, asks the Mapterhorn tile server directly, one zoom-12 tile per selected place, for an approximate ground height. That is Mapterhorn's own dataset, not Maptoolkit's service; its FAQ allows commercial use of the endpoint, caching and offline storage, and every source it aggregates asks for attribution only, which the visible `© Mapterhorn` credit gives; on the map it is part of the map's attribution, and the 3D scene adds it to Cesium's credits while a place is marked. Mapterhorn's FAQ points to that link to its list of sources as the way to credit them and does not ask for a credit beside a value, so the elevation section carries none; its own credit never shows inside the card, and the view's stays visible beside it. It is never sampled from Maptoolkit's cartographic tiles, and Maptoolkit's paid Elevation API is not used.
- **Not for navigation.** No navigation, routing or safety-critical use; the map is for orientation only.
- **Best effort.** The service has no SLA, applies rate limits (higher for a free registered Referer), may change endpoints and terms, and may be discontinued with 90 days' notice.

Mountain records and photographs live in the production database and object storage, not in the source tree, and the original image files are not part of this repository.

## Status

Live at [serendipeak.com](https://serendipeak.com) and actively maintained. Features, data and internal interfaces may evolve.

## License

All rights reserved. No open-source license is granted for reuse or redistribution.
