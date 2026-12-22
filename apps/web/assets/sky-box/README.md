# Sky box faces

The six cube faces behind the stars of the 3D stage and the atlas. They are Cesium's own Earth sky
box images, `tycho2t3_80_{px,mx,py,my,pz,mz}`, re-encoded from JPEG to lossy WebP. Same images,
same 1024 x 1024 resolution, same file names and same axes as `SkyBox.createEarthSkyBox`; only the
encoding changed.

|           | JPEG in the `cesium` package | WebP here         |
| --------- | ---------------------------- | ----------------- |
| Six faces | 847 KiB                      | 401 KiB (-52.6 %) |

## Provenance, terms of use and attribution

- **Source.** `node_modules/cesium/Build/Cesium/Assets/Textures/SkyBox/tycho2t3_80_*.jpg`, the
  files `SkyBox.createEarthSkyBox` loads. `manifest.json` records the SHA-256 of each one, and a
  test fails when the installed package ships different images.
- **Origin.** `LICENSE.md` of CesiumJS lists them under "Sky box images from NASA":
  <http://maps.jpl.nasa.gov/stars.html> and
  <http://svs.gsfc.nasa.gov/vis/a000000/a003500/a003572/>, with the terms of use being NASA's
  media guidelines. The second link is NASA's visualization of the Tycho and Hipparcos star
  catalogues (the file names refer to Tycho-2), built from data served by the ESO/ECF catalogue
  server. NASA credits the animators Tom Bridgman and Ernie Wright; that page states no copyright
  or licence of its own.
- **Terms.** NASA's current Images and Media Usage Guidelines
  (<https://www.nasa.gov/nasa-brand-center/images-and-media/>, read 2026-12-22) say NASA content
  is generally not subject to copyright in the United States and may be used for educational and
  informational purposes. Its conditions: acknowledge NASA as the source; do not imply that NASA
  endorses the site or any product; do not use the NASA insignia or logotype without clearance.
  Editorial use that is not promotional is allowed. The images contain no logo, people or
  third-party copyrighted material. The Apache-2.0 licence of the `cesium` package covers its own
  code, not these images.
- **How the site complies.** The faces are a background of stars in the 3D stage; they are not
  presented as NASA material, carry no NASA marks and imply no endorsement. Credit is given in the credits note at the end of the About page
  (`src/about/aboutCopy.ts`, English and Spanish) and here: _Star map images: NASA Scientific
  Visualization Studio (Tycho and Hipparcos catalogues), distributed with CesiumJS and re-encoded to
  WebP._ The only
  modification is the re-encoding described below. If the site starts using the sky outside the 3D
  stage (marketing, merchandise, social images), revisit the guidelines first.

## Where they are published

`npm run cesium:assets` publishes these files under `Assets/Textures/SkyBox/` of the Cesium
revision (`/cesium/<revision>/`) **instead of** the package's JPEG faces, which are not published.
The revision hashes them, so a changed face gets a new address and keeps the immutable cache
policy of that path. `src/stage/globe/cesium/skyBox.ts` builds the `SkyBox` from the same paths.

The production image copies this directory too: `next.config.ts` computes the revision at start-up
and needs the faces to arrive at the same value as the build.

## Regenerating them

Needs `cwebp` 1.6.0 on the PATH (libwebp; `brew install webp`).

```bash
npm run sky-box:build
git diff --exit-code assets/sky-box   # a rerun with the same cwebp writes identical bytes
```

The script checks each source against `manifest.json`, then runs
`cwebp -q 75 -m 6 <face>.jpg -o <face>.webp` on it. Another libwebp version can write different
bytes at the same quality; compare the result by eye before keeping it.

When a Cesium upgrade changes the sky images, the test above fails. Update the hashes in
`manifest.json` (`shasum -a 256` on the six JPEG files), rebuild, and review the faces with the
camera pulled back far enough to see the sky.

## Why this encoding

Quality 75 keeps the faint stars. The star map is mostly black with thousands of one- and
two-pixel points, so:

- Lowering WebP quality to 60 or 70, or turning off its noise shaping, left visible blocks in the
  black.
- Clipping the near-black range or halving the resolution to 512 px saved more, and erased the
  dimmest stars or blurred the bright ones.
- Grayscale JPEG and AVIF stayed above 450 KiB.

At quality 75 the encoded faces hold 87 % of the originals' pixels brighter than level 12
(PSNR 37.2 dB) and look the same as them at 1:1 in the atlas and with the camera pulled back.
