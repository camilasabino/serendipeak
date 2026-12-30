# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2.3", "pillow>=11.3"]
# ///
"""Draws the silhouette of each continent, small enough for a row, from Natural Earth's countries.

    uv run scripts/continents/draw.py ne_50m_admin_0_countries.geojson

The file is public domain: https://github.com/nvkelso/natural-earth-vector/tree/master/geojson

Each continent is seen from above its own middle, in equal areas, and fills the same box: they are
to be told apart, not compared. Countries go where the catalog puts their mountains, so Russia is
split at the Urals and New Guinea is all in Oceania. Islands too small to be seen are left out.
"""

import argparse
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

WEB = Path(__file__).resolve().parents[2]

BOX = 100
"""Units on each side of a drawing."""
RASTER = 1536
MARGIN = 8
SMALLEST = 0.0016
"""Share of the box below which an island is left out."""
TOLERANCE = 0.6
"""Units a simplified coast may stray from the traced one."""

URALS = (
    (50, 58),
    (52, 59.5),
    (58, 59.5),
    (61, 59),
    (64, 59.5),
    (66, 62),
    (68, 66),
    (70, 68),
)
"""The ridge, as latitudes and the longitude it has at each."""
WEST_OF_NEW_GUINEA = 130.5

# The point each continent is seen from, and the longitudes and latitudes it is drawn within. An
# east below its west crosses the antimeridian.
VIEWS = {
    "AF": ((18, 2), (-19, 52, -36, 38)),
    "AN": ((0, -90), (-180, 180, -90, -60)),
    "AS": ((92, 32), (25, -168, -11, 78)),
    "EU": ((24, 53), (-25, 66, 34.5, 71.5)),
    "NA": ((-92, 46), (-169, -11, 7, 84)),
    "OC": ((146, -24), (112, 180, -48, 0)),
    "SA": ((-60, -20), (-82, -34, -56, 13)),
}
NAMES = {
    "Africa": "AF",
    "Antarctica": "AN",
    "Asia": "AS",
    "Europe": "EU",
    "North America": "NA",
    "Oceania": "OC",
    "South America": "SA",
}


def continent_of(country, west):
    """The continent of a part of a country, given where it begins."""
    if country["ADM0_A3"] == "IDN" and west > WEST_OF_NEW_GUINEA:
        return "OC"
    return NAMES.get(country["CONTINENT"])


def rings(collection, code):
    """The outlines of a continent's land, as longitudes and latitudes."""
    for feature in collection["features"]:
        geometry = feature["geometry"]
        parts = geometry["coordinates"]
        for part in [parts] if geometry["type"] == "Polygon" else parts:
            ring = np.array(part[0], dtype=float)
            if feature["properties"]["ADM0_A3"] == "RUS":
                if code == "EU":
                    yield side_of_urals(ring, west=True)
                elif code == "AS":
                    yield side_of_urals(ring, west=False)
            elif continent_of(feature["properties"], ring[:, 0].min()) == code:
                yield ring


def side_of_urals(ring, west):
    # Chukotka lies past the antimeridian, east of everything else in Russia.
    if ring[:, 0].max() < 0:
        return ring[:0] if west else ring
    latitudes, longitudes = zip(*URALS, strict=True)

    def ridge(latitude):
        return np.interp(latitude, latitudes, longitudes)

    beyond = ring[:, 0] - ridge(ring[:, 1])
    inside = (beyond <= 0) == west
    if not inside.any():
        return ring[:0]
    # Starting inside, every way out is followed by its way back in, along the ridge.
    ring, beyond, inside = (
        np.roll(v, -int(inside.argmax()), axis=0) for v in (ring, beyond, inside)
    )
    kept = []
    for i, point in enumerate(ring):
        after = (i + 1) % len(ring)
        if inside[i]:
            kept.append(point)
        if inside[after] != inside[i]:
            cut = point + (ring[after] - point) * beyond[i] / (
                beyond[i] - beyond[after]
            )
            if inside[i]:
                way_out = cut
            else:
                along = np.linspace(way_out[1], cut[1], 24)
                kept.extend(np.column_stack((ridge(along), along)))
    return np.array(kept).reshape(-1, 2)


def within(ring, bounds):
    """Whether the middle of an outline falls inside the bounds: distant islands are not drawn."""
    west, east, south, north = bounds
    longitude, latitude = (ring.min(axis=0) + ring.max(axis=0)) / 2
    across = (
        west <= longitude <= east
        if west < east
        else longitude >= west or longitude <= east
    )
    return across and south <= latitude <= north


def project(ring, center):
    """Lambert's azimuthal equal-area projection."""
    longitude, latitude = np.radians(ring).T
    middle, parallel = map(math.radians, center)
    turn = longitude - middle
    sine, cosine = math.sin(parallel), math.cos(parallel)
    toward = np.cos(latitude) * np.cos(turn)
    k = np.sqrt(2 / (1 + sine * np.sin(latitude) + cosine * toward))
    x = k * np.cos(latitude) * np.sin(turn)
    y = k * (cosine * np.sin(latitude) - sine * toward)
    return np.column_stack((x, -y))


def fill(outlines):
    """The outlines painted as one, so the borders between countries are gone."""
    points = np.vstack(outlines)
    low, high = points.min(axis=0), points.max(axis=0)
    scale = (RASTER - 2 * MARGIN) / (high - low).max()
    offset = (RASTER - (high - low) * scale) / 2
    image = Image.new("1", (RASTER, RASTER))
    draw = ImageDraw.Draw(image)
    for outline in outlines:
        draw.polygon(
            [tuple(p) for p in (outline - low) * scale + offset], fill=1, outline=1
        )
    return np.array(image)


def trace(land):
    """The closed outlines around the land, clockwise; those around water come out the other way."""
    padded = np.pad(land, 1)
    follow = {}
    edges = (
        (padded[1:, 1:] & ~padded[:-1, 1:], (1, 0)),
        (padded[:-1, :-1] & ~padded[1:, :-1], (-1, 0)),
        (padded[1:, :-1] & ~padded[1:, 1:], (0, 1)),
        (padded[:-1, 1:] & ~padded[:-1, :-1], (0, -1)),
    )
    for found, (dx, dy) in edges:
        for y, x in np.argwhere(found):
            follow.setdefault((int(x), int(y)), []).append((int(x) + dx, int(y) + dy))
    while follow:
        start = point = next(iter(follow))
        loop = []
        while True:
            loop.append(point)
            following = follow[point]
            point_after = following.pop()
            if not following:
                del follow[point]
            point = point_after
            if point == start:
                break
        yield np.array(loop, dtype=float)


def signed_area(loop):
    x, y = loop.T
    return float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)) / 2


def simplify(line, tolerance):
    """Douglas and Peucker's, on an open line."""
    if len(line) < 3:
        return line
    chord = line[-1] - line[0]
    length = math.hypot(*chord)
    away = line - line[0]
    distance = (
        np.abs(chord[0] * away[:, 1] - chord[1] * away[:, 0]) / length
        if length
        else np.hypot(*away.T)
    )
    farthest = int(distance.argmax())
    if distance[farthest] <= tolerance:
        return line[[0, -1]]
    return np.vstack(
        (
            simplify(line[: farthest + 1], tolerance)[:-1],
            simplify(line[farthest:], tolerance),
        )
    )


def path_of(loop):
    loop = loop * BOX / RASTER
    opposite = int(np.hypot(*(loop - loop[0]).T).argmax())
    closed = np.vstack((loop, loop[:1]))
    points = np.vstack(
        (
            simplify(closed[: opposite + 1], TOLERANCE)[:-1],
            simplify(closed[opposite:], TOLERANCE)[:-1],
        )
    )
    points = np.rint(points).astype(int)
    steps = [step for step in np.diff(points, axis=0) if step.any()]
    return (
        f"M{points[0][0]} {points[0][1]}l"
        + " ".join(f"{x} {y}" for x, y in steps)
        + "z"
    )


def silhouette(collection, code):
    center, bounds = VIEWS[code]
    outlines = [
        project(ring, center)
        for ring in rings(collection, code)
        if len(ring) > 2 and within(ring, bounds)
    ]
    loops = [(signed_area(loop), loop) for loop in trace(fill(outlines))]
    kept = [pair for pair in loops if pair[0] >= SMALLEST * RASTER**2]
    return "".join(path_of(loop) for _, loop in sorted(kept, key=lambda pair: -pair[0]))


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("countries", type=Path)
    parser.add_argument("--out", type=Path, default=WEB / "src/atlas/continents.json")
    options = parser.parse_args()
    collection = json.loads(options.countries.read_text())
    drawn = {code: silhouette(collection, code) for code in VIEWS}
    options.out.write_text(json.dumps(drawn, indent="\t") + "\n")
    print(", ".join(f"{code} {len(path)}" for code, path in drawn.items()))


if __name__ == "__main__":
    main()
