# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2.3", "pillow>=11.3"]
# ///
"""Draws the planet for the atlas's two views, in the two hands of the mountains' drawings.

    uv run scripts/relief/planet.py

    <out>/planet/globe.avif      as a globe: hachured relief and seas in parallels, 1080 px
    <out>/planet/sheet.avif      the same on a flat sheet, 1440 px; both pale on black
    <out>/planet/contours.svg    the sheet's coasts and contour lines over a graticule

The globe is seen from where the atlas camera rests, in the same perspective, and the sheet is the
whole world in Web Mercator around the same meridian as the atlas map, so what follows a loader
takes its place. Heights are exaggerated and evened out: true ones would not show.
"""

import argparse
import math
import tempfile
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from draw import (
    OVERSAMPLING,
    SHEET,
    SNOW,
    SNOW_RGB,
    TILE,
    WEB,
    contours,
    draw_plan,
    pen_strokes,
    smooth,
)
from PIL import Image

ZOOM = 3
TILES_ACROSS = 2**ZOOM
WORLD = TILES_ACROSS * TILE

LATITUDE, LONGITUDE = 20, 10
"""The centre of the atlas overview, ATLAS_VIEW in src/stage/globe/atlasView.ts."""
DISTANCE = 2.6
"""From the planet's centre, in radii. The overview's own varies a little with the stage's shape."""
DISC = 0.96
"""The planet's share of the drawing's width, which src/shell/StageLoader.module.css relies on."""

SIZE = 1080
SAMPLES = 301
SHEET_SIZE = 1440
SHEET_SAMPLES = 481
CELL = 100.0
RELIEF = 0.32
SHEET_RELIEF = 0.24
"""Less than the globe's: its samples lie farther apart, which already steepens every slope."""
HIGHEST = 4000
RIM = 0.34
"""How far in from the edge the relief fades: there a slope is seen edge-on and has no end."""

STRENGTH = 1.45
"""Its strokes are finer than a mountain's, so they are inked more heavily."""

SHEET_LIGHT = 0.7
"""A flat sheet has no shaded side."""

PARALLELS = 3
GRATICULE = 15
LEVELS = (500, 1000, 2000, 3000)


def download(directory, tile):
    path = directory / f"{tile[0]}_{tile[1]}.webp"
    if path.exists():
        return
    request = urllib.request.Request(
        f"https://tiles.mapterhorn.com/{ZOOM}/{tile[0]}/{tile[1]}.webp",
        headers={"User-Agent": "relief-drawings/1.0"},
    )
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            path.write_bytes(response.read())
    except urllib.error.HTTPError as error:
        # Open sea has no tile, and is drawn as height zero.
        if error.code != 404:
            raise


def world_heights(directory):
    directory.mkdir(parents=True, exist_ok=True)
    tiles = [(x, y) for x in range(TILES_ACROSS) for y in range(TILES_ACROSS)]
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(lambda tile: download(directory, tile), tiles))
    world = np.zeros((WORLD, WORLD))
    for x, y in tiles:
        path = directory / f"{x}_{y}.webp"
        if path.exists():
            rgb = np.asarray(Image.open(path).convert("RGB")).astype(float)
            world[y * TILE : (y + 1) * TILE, x * TILE : (x + 1) * TILE] = (
                rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
            )
    return world


def seen(size):
    """What each point of a square drawing sees: where on the planet, if at all, facing where."""
    across = np.linspace(-1, 1, size) / DISC / math.sqrt(DISTANCE**2 - 1)
    x, y = np.meshgrid(across, -across)
    ray = x * x + y * y + 1
    reach = DISTANCE**2 - ray * (DISTANCE**2 - 1)
    along = (DISTANCE - np.sqrt(np.maximum(reach, 0))) / ray
    facing = np.stack([x * along, y * along, DISTANCE - along])
    facing /= np.linalg.norm(facing, axis=0)
    tilt = math.radians(LATITUDE)
    north = facing[1] * math.cos(tilt) + facing[2] * math.sin(tilt)
    outward = facing[2] * math.cos(tilt) - facing[1] * math.sin(tilt)
    latitude = np.degrees(np.arcsin(np.clip(north, -1, 1)))
    longitude = LONGITUDE + np.degrees(np.arctan2(facing[0], outward))
    return latitude, longitude, reach >= 0, facing


def unrolled(size):
    """What each point of the flat sheet shows."""
    across = np.linspace(0, 1, size)
    x, y = np.meshgrid(across, across)
    latitude = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * y))))
    return latitude, LONGITUDE - 180 + 360 * x


def at(world, latitude, longitude):
    bounded = np.radians(np.clip(latitude, -85, 85))
    mercator = np.arctanh(np.sin(bounded)) / (2 * math.pi)
    px = ((longitude + 180) / 360 * WORLD - 0.5) % WORLD
    py = np.clip((0.5 - mercator) * WORLD - 0.5, 0, WORLD - 2)
    i, j = np.floor(py).astype(int), np.floor(px).astype(int)
    fy, fx, k = py - i, px - j, (j + 1) % WORLD
    upper = world[i, j] * (1 - fx) + world[i, k] * fx
    lower = world[i + 1, j] * (1 - fx) + world[i + 1, k] * fx
    return upper * (1 - fy) + lower * fy


def relief(world):
    latitude, longitude, visible, facing = seen(SAMPLES)
    inwards = np.clip((facing[2] - 1 / DISTANCE) / RIM, 0, 1)
    fading = inwards * inwards * (3 - 2 * inwards)
    return evened(world, latitude, longitude) * visible * fading


def evened(world, latitude, longitude):
    height = np.maximum(at(smooth(world, 2), latitude, longitude), 0)
    return HIGHEST * (height / HIGHEST) ** 0.8


def draw_sea(world, latitude, longitude, visible, light):
    """Parallels over the water, heavier in the shade, with the coasts."""
    water = np.abs(at(world, latitude, longitude)) < 1
    away = np.abs(latitude / PARALLELS - np.round(latitude / PARALLELS)) * PARALLELS
    degrees = np.hypot(*np.gradient(latitude)) + 1e-9
    lines = np.clip(1.25 + 2.6 * (1 - light) - away / degrees, 0, 1) * (0.24 + 0.4 * light)
    land = visible & ~water
    coast = np.zeros_like(land)
    for step in (1, 2, 3):
        for axis in (0, 1):
            coast |= land ^ np.roll(land, step, axis)
    return np.maximum(lines * (visible & water), coast * 0.62)


def engrave(heights, sea, size):
    span = (len(heights) - 1) * CELL
    strokes = np.asarray(draw_plan(heights, span, size)).astype(float)
    strokes = np.minimum(strokes * STRENGTH, SNOW_RGB)
    sea = Image.fromarray((sea * 255).astype("uint8")).resize((size, size), Image.LANCZOS)
    sea = np.asarray(sea).astype(float)[..., None] / 255 * np.array(SNOW_RGB)
    return Image.fromarray(np.maximum(strokes, sea).round().astype("uint8"))


def draw_globe(world):
    side = SIZE * OVERSAMPLING
    latitude, longitude, visible, facing = seen(side)
    light = np.clip(-0.55 * facing[0] + 0.55 * facing[1] + 0.63 * facing[2], 0, 1)
    sea = draw_sea(world, latitude, longitude, visible, light)
    radius = np.hypot(*np.meshgrid(*[np.linspace(-1, 1, side) / DISC] * 2))
    edge = np.clip(1 - np.abs(radius - 1) * side * DISC / 6, 0, 1) * 0.75
    return engrave(relief(world) * RELIEF, np.maximum(sea, edge), SIZE)


def draw_sheet(world):
    latitude, longitude = unrolled(SHEET_SIZE * OVERSAMPLING)
    everywhere = np.ones_like(latitude, bool)
    sea = draw_sea(world, latitude, longitude, everywhere, SHEET_LIGHT)
    heights = evened(world, *unrolled(SHEET_SAMPLES))
    return engrave(heights * SHEET_RELIEF, sea, SHEET_SIZE)


def graticule():
    """Meridians and parallels, evenly heavy, as straight lines across the sheet."""
    meridians = (math.ceil((LONGITUDE - 180) / GRATICULE) + i for i in range(360 // GRATICULE))
    across = [(line * GRATICULE - LONGITUDE + 180) / 360 * SHEET for line in meridians]
    angles = np.radians(np.arange(-75, 90, GRATICULE))
    down = (0.5 - np.arctanh(np.sin(angles)) / (2 * math.pi)) * SHEET
    verticals = "".join(f"M{x:.0f} 0V{SHEET}" for x in across)
    return verticals + "".join(f"M0 {y:.0f}H{SHEET}" for y in down)


def draw_contours(world):
    size = 2 * SHEET_SAMPLES - 1
    land = np.maximum(at(smooth(world, 2), *unrolled(size)), 0)
    scale = SHEET / (size - 1)

    def lines(level, shortest):
        found = contours(land, level)
        return "".join(pen_strokes(line, scale) for line in found if len(line) > shortest)

    heights = "".join(lines(level, 24) for level in LEVELS)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SHEET} {SHEET}" fill="none" '
        f'stroke="{SNOW}" stroke-linejoin="round">'
        f'<path d="{graticule()}" stroke-width="1.5" stroke-opacity=".3"/>'
        f'<path d="{heights}" stroke-width="1.5" stroke-opacity=".55"/>'
        f'<path d="{lines(3, 12)}" stroke-width="2.6" stroke-opacity=".85"/></svg>'
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--tiles", type=Path, default=Path(tempfile.gettempdir()) / "planet-tiles")
    parser.add_argument("--out", type=Path, default=WEB / "public/relief/v1")
    options = parser.parse_args()

    world = world_heights(options.tiles)
    folder = options.out / "planet"
    folder.mkdir(parents=True, exist_ok=True)
    draw_globe(world).save(folder / "globe.avif", quality=44, speed=4)
    draw_sheet(world).save(folder / "sheet.avif", quality=36, speed=4)
    (folder / "contours.svg").write_text(draw_contours(world))


if __name__ == "__main__":
    main()
