# SerendiPeak media

Screenshots for the root [README](../../README.md) and technical reference. The logo files for documents and the repository's social preview live in [`docs/brand/`](../brand/); [Brand images](#brand-images) covers them and the site's link preview images.

```text
docs/media/
├── atlas.*.webp                 # Atlas, desktop
├── today.*.webp                 # Cerro El Plata as mountain of the day, desktop
├── mountain-view.*.webp         # K2 mountain page in 3D, desktop
├── point-info.*.webp            # Point info on the K2 terrain, desktop
├── mountain-view-details.*.webp # Aconcagua with the details panel widened, desktop
├── mountain-view-mobile.*.webp  # Matterhorn mountain page in 3D, phone
├── atlas-mobile.*.webp          # Atlas, phone
└── camera-editor.webp           # Camera Editor on the saved camera of Kilimanjaro, desktop 1440x900 (technical reference, not used in the README)
```

Each product screenshot exists in English (`*.en.webp`, used by `README.md`) and in Spanish (`*.es.webp`, used by `README.es.md`). The README images show several mountains on purpose. See [Credits and rights](#credits-and-rights).

No image shows a **Topo** map. The mountain-page and Atlas captures show the 3D view (a globe in the Atlas) and include the **3D / Topo** switch, which is part of the stage. See [Topographic map screenshots](#topographic-map-screenshots).

## Conventions

- Capture real product pages, never mockups, in a Chromium with working WebGL. Headless Chromium with software WebGL (`--use-angle=swiftshader --enable-unsafe-swiftshader`) is enough.
- Desktop images are 1896x1090 crops of the browser window; phone images come from a phone emulation at 384x854 CSS pixels. Neither includes browser or emulator chrome. The saved camera of a mountain adapts to the stage size, so keep one window size across a set.
- The Atlas opens in **3D** on a fresh visit; capture it that way.
- Prefer each mountain's saved camera: no `setView`, `flyTo` or `lookAt`, and no Camera Editor query.
- Use the production imagery configuration, `NEXT_PUBLIC_CESIUM_IMAGERY_MODE=world`. Sentinel-2, the development default, renders snow nearly white and does not look like the deployed site.
- Serve a production build (`next build` with `NEXT_PUBLIC_CESIUM_IMAGERY_MODE=world`, then `next start`) so the Next.js development indicator never appears in the scene. Set `NEXT_DIST_DIR` to keep the build away from the `.next` that a running development server uses.
- World Imagery uses up the ion account's imagery sessions, so use one load per viewport: open the first route directly, take every frame needed, and reach the other routes and the other language by client-side navigation, which keeps the same viewer and applies each saved camera. Check the script against a page without a scene first.
- Capture one page at a time. Several browsers loading terrain at once leave tiles at a low level of detail, and a scene can fail to load entirely.
- Wait for the real scene before capturing: no status message left in the stage, no `role="alert"`, the photograph decoded, the fonts loaded, and a few seconds for terrain and imagery tiles to settle. A loading or failure state is never acceptable.
- Use public pages only. The Camera Editor reads everything from its query and writes nothing; use only data the public API already serves for a published mountain, and never click **Save camera…**.
- Never crop, cover or retouch the Cesium ion logo or the **Data attribution** link in the scene; they must stay visible in every capture and in anything derived from it.
- Aim for under about 300 KB per file. Terrain imagery compresses poorly: the expanded-panel captures are close to 400 KB and are kept as delivered.
- The Atlas globe turns slowly (about 1.2° per second), so its framing depends on when the frame is taken. Capture it about 12 seconds after the stage is ready, which frames Europe and Africa as the earlier captures did; never pause or drag the globe to compose it.
- A mountain page opened directly has no **Back to atlas** link, which only appears for a visitor who arrived from the Atlas. Do not navigate through the Atlas just to show it.
- For the expanded-panel capture press **Widen the panel** once the mountain has settled, then wait again before taking the frame.
- For phone captures use a touch-enabled mobile emulation and the highest device scale factor available, so the text stays sharp.

## Regenerating a screenshot

When the deployed site already shows the interface to capture, open it there and skip step 1: it has the production imagery and catalog. Otherwise start from a local build.

1. Build and serve the production build on a spare port, away from a running development server, against a local API with a published catalog (the page is rendered on the server, so the API's CORS origin does not matter for these routes):

   ```bash
   cd apps/web
   NEXT_DIST_DIR=.next-e2e/readme-media NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 \
     NEXT_PUBLIC_CESIUM_IMAGERY_MODE=world npm run build
   NEXT_DIST_DIR=.next-e2e/readme-media NEXT_PUBLIC_API_BASE_URL=http://localhost:8000 \
     npx next start -p 3100
   ```

   `.next-e2e/` is ignored by Git. `NEXT_PUBLIC_CESIUM_ION_TOKEN` comes from `apps/web/.env.local`. Then open the page at the target viewport, for example `http://localhost:3100/mountains/k2`. The Atlas is `/atlas`.
2. Only for a Camera Editor reference (never for the public pages), use `/editorial/camera?mountain=<id>&slug=<slug>&name=<name>&lat=<lat>&lon=<lon>&elevation=<m>&heading=<deg>&pitch=<deg>&range=<m>&fx=<x>&fy=<y>`, with the values from the mountain's public API response.
3. Take a PNG screenshot of the viewport (Playwright's `page.screenshot` works well). The Atlas globe turns slowly, so each capture frames it slightly differently.
4. Convert it with `cwebp` (`brew install webp`):

```bash
cwebp -q 82 -m 6 screenshot.png -o docs/media/mountain-view.en.webp
```

   `mountain-view-details.*.webp` uses `-q 76`: at 82 it is well over the size limit.

## Topographic map screenshots

The Topo views, on mountain pages and in the Atlas, draw Maptoolkit cartography, and the [Maptoolkit terms](https://www.maptoolkit.org/tos) bar the map from static documents and other fixed media. A screenshot of either in the README or in this folder is therefore **pending**: do not capture, commit or publish one unless Maptoolkit has given written permission for that use. Do not substitute an artificial or redrawn map.

If permission is granted, the proposed addition is one capture of a mountain page already shown here (K2, 1896x1090, canonical camera, Topo active, the Maptoolkit logo and the full `© Maptoolkit © OpenStreetMap © Mapterhorn` line visible and uncropped), taken with the conventions above and credited next to the image.

Separately, the Community License eligibility of an independent developer has not been confirmed with Maptoolkit. The Topo view is already deployed, so this remains an open question (see [docs/deployment.md](../deployment.md#4-deploying-changes)).

## Brand images

The identity is the Pass mark, the Archivo wordmark and the hachure engravings. The mark's outlines are never edited. In two colours (snow and ochre) it needs a dark ground, because the snow half vanishes on a light one; on a light ground it is set in a single ink.

| File | What it is | Used by |
| --- | --- | --- |
| `apps/web/public/brand/pass.svg` | The mark in two colours | The READMEs on GitHub's dark theme; the source of the copy in `BrandLogo` and of the one in the Studio |
| `docs/brand/pass-ink.svg` | The mark in one dark ink | The READMEs on GitHub's light theme |
| `docs/brand/pass-horizontal.svg` | Mark and name, outlined | `scripts/brand/draw.mjs` |
| `apps/web/public/brand/serendipeak-mark-v3.png` | 1200x1200, the mark on `--sp-basalt` | Open Graph image of every page that is not about one mountain |
| `apps/web/public/brand/serendipeak-mark.png` | The same file | The web service's health check, and older links |
| `apps/web/public/brand/serendipeak-mountain-social-v3.png` | 1200x630, the logo beside Fuji's engraving | Open Graph image of a mountain without a photograph that can be shared |
| `docs/brand/social-preview.png` | 1280x640, the logo and tagline beside the engraved globe | GitHub's social preview, uploaded by hand under Settings → General → Social preview; GitHub does not read it from the repository and no page serves it |

`apps/web/scripts/brand/draw.mjs` draws the four PNG files from the logo, the engravings in `public/relief/`, the fonts and `tokens.css`. From `apps/web`:

```bash
node scripts/brand/draw.mjs /tmp/brand   # a trial, to look at
node scripts/brand/draw.mjs              # replaces the published files
```

- **A changed Open Graph image needs a new name.** Social platforms cache a preview by its URL. Rename the output to the next `-vN` in the script, `BRAND_IMAGE_PATH` or `MOUNTAIN_CARD_PATH` in `socialMetadata.tsx` and the redirects of the former names in `next.config.ts`, and review the alt text in `metadataCopy.ts`. `serendipeak-mark.png` keeps its name.
- **Size.** They are palette PNGs under 300 KB, because WhatsApp ignores `og:image` files over roughly 600 KB and falls back to a text-only preview; a unit test enforces the limit for the mountain card.
- **One card for every mountain.** The mountain card is a single static image with Fuji's engraving, whichever mountain is shared; no card is drawn per mountain.
- **No providers' imagery.** None of them contains a photograph, satellite imagery, a Cesium capture or a Topo map. The engravings are drawn from Mapterhorn's terrain model, so the images that show one print its credit.
- **The Studio** serves its own copies of `pass.svg`, `pass-favicon.svg` and `pass-favicon.ico` from `services/api/serendipeak/studio/static/studio/brand/`, and a test compares them with the web app's.

## Credits and rights

The repository license ("All rights reserved") does not cover the third-party material shown in these images.

- **Photographs**: the captures show them resized inside the product page, where the product itself credits the author and license under **About this photo**.
  - `mountain-view.*.webp` and `point-info.*.webp` (K2): "Chogori.jpg" by Zacharie Grossen, licensed [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0), from [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Chogori.jpg).
  - `mountain-view-details.*.webp` (Aconcagua): photograph by Jorge Díaz, licensed [CC BY-SA 2.0](https://creativecommons.org/licenses/by-sa/2.0), from [Flickr](https://flic.kr/p/aXmBqz).
  - `today.*.webp` (Cerro El Plata): "The Andes from Mendoza" by Steve Peck, licensed [CC BY 2.0](https://creativecommons.org/licenses/by/2.0), from [Flickr](https://www.flickr.com/photos/willetlunch/52678000012). The catalog records the author and source but no license; the license was read from the source page on 2026-12-31.
  - The other captures show no photograph.
- **Relief drawings** (the engravings and profiles beside K2, Aconcagua and Cerro El Plata, the mountain card and the social preview): drawn by `apps/web/scripts/relief/` from [Mapterhorn](https://mapterhorn.com/attribution)'s terrain model, which also supplies the elevation in the Point info captures.
- **3D terrain** (every capture): Cesium World Terrain, streamed through Cesium ion. Cesium's terms allow images of its services in promotional material provided its attribution stays intact, and its [content usage and attribution guide](https://cesium.com/learn/ion/content-usage-and-attribution-guide/) requires the Cesium ion logo to be prominent and the data attribution details to be visible in static images (the "Data attribution" link alone is not enough). The root README therefore prints the terrain, imagery and photograph credits as visible text directly under its screenshots, which is the guide's "caption" approach. The README images are deliberately not links to the standalone files, so none is offered without that caption; the files are still reachable by their repository path, and they keep the scene's own logo and **Data attribution** link unaltered. Anyone reusing an image elsewhere must carry the credits with it.

Review of the terms (guide, [Appendix B](https://cesium.com/legal/third-party-terms/) and [Appendix B-1, Bing Maps Content](https://cesium.com/legal/terms-for-bing/), read 2026-11-24): the guide requires visible attribution details in static content made with Cesium ion Asset Depot assets, says screenshots nowhere by name, and warns that some providers limit renderings that include their data. Appendix B forbids removing, obscuring or blocking attribution. The Bing terms allow content only "to access and display maps and related information", forbid copying or archiving the content and obscuring Microsoft's notices, and say nothing about screenshots, static images or published material. Not read: the Bing Maps end-user terms and Microsoft's brand guidelines that Appendix B-1 links. The guide also says Cesium ion's Bing access runs "at least through September 2026", a date that has passed; nothing here checks what the service serves now. **Unresolved:** no document reviewed expressly permits republishing screenshots of World Imagery, so the right to reproduce the imagery in these images is not confirmed. The credits and the unmodified attribution are kept as the conservative course, and the images are kept because they show the product as a portfolio project, not because clearance was established. The terrain credits, as the scene's own **Data attribution** panel lists them: data available from the U.S. Geological Survey, © CGIAR-CSI, produced using Copernicus data and information funded by the European Union - EU-DEM layers, data available from Land Information New Zealand, data available from data.gov.uk, data courtesy Geoscience Australia.
- **Satellite imagery** (every capture): Cesium World Imagery from Cesium ion, the imagery the deployed site uses (`world` mode). Credits as the scene's **Data attribution** panel lists them: © 2026 Microsoft Corporation, © Mapbox, © Maxar, ©CNES (2026) Distribution Airbus DS, Earthstar Geographics SIO. These images show the product as a portfolio project; Cesium World Imagery stays subject to its providers' terms, which the repository license does not cover. The attribution strip in each capture is the scene's own.
- **Camera Editor reference** (`camera-editor.webp`): the same Cesium World Terrain and World Imagery as the other captures, so it carries the same credits. It shows no photograph and no scene beyond the Kilimanjaro scene and the editor's own panel. (An earlier version used Sentinel-2 imagery from Cesium ion, EOxCloudless under CC BY-NC-SA; no current image does.)
- **Starfield**: the Atlas captures show CesiumJS's built-in sky box, whose star images come from NASA (see the [CesiumJS license notices](https://github.com/CesiumGS/cesium/blob/main/LICENSE.md), "Sky box images from NASA", and [NASA's media guidelines](https://www.nasa.gov/nasa-brand-center/images-and-media/)).
- **Brand artwork and typefaces**: the SerendiPeak mark and wordmark; Archivo and Source Serif 4 (served as SP Serif), open-licensed (SIL Open Font License) fonts self-hosted by the product.

The product captures were taken by hand on 2026-12-31 from the deployed site, with its production imagery and catalog, in English and Spanish; only the browser chrome, the emulator frame and the surrounding margins were removed. The Camera Editor reference is from 2026-12-29. K2 and Point info show the signs of Mount Kailash, Nanga Parbat and Khan Tengri; Aconcagua differs between languages in compass heading, and the Spanish capture has the summit markers hidden. Each image shows the Cesium ion logo and the scene's **Data attribution** link, and the credits above apply to it. The terrain and imagery credit lists above were read from the attribution panel on 2026-12-30 and were not read again for these captures.
