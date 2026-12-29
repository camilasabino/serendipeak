# /// script
# requires-python = ">=3.12"
# dependencies = ["numpy>=2.3", "pillow>=11.3"]
# ///
"""Draws the relief of every published mountain, or only of those named, from Mapterhorn's terrain.

    uv run scripts/relief/draw.py --api http://localhost:8000 [slug ...]

Each mountain gets the same 12 km, north up, centred on the model's own summit:

    <out>/plan/<slug>.avif     hachures from above, 720 px, pale on black to be laid with `screen`
    <out>/small/<slug>.avif    the same drawing at 384 px
    <out>/contours/<slug>.svg  its contour lines, over the same ground, every fifth one heavier
    <out>/columns/<slug>.svg   the cut west to east through the summit, over a vertical every 500 m

and its entry in the profiles file. A drawing depends on the terrain alone. The profiles come out
the same anywhere; the hachures only on the same build of NumPy, since a last decimal moves the
strokes after it, though never the look. Terrain tiles are kept in --tiles between runs.
"""

import argparse
import json
import math
import tempfile
import time
import urllib.error
import urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from functools import partial
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

WEB = Path(__file__).resolve().parents[2]
TILES_URL = "https://tiles.mapterhorn.com/12"
TILES_ACROSS = 2**12
TILE = 512
METERS_PER_DEGREE = 111_320

HALF = 6000.0
"""Meters from the summit to each side of a drawing."""
SUMMIT_REACH = 400
"""The model's summit is rarely on the catalog's coordinates to the meter."""

SAMPLES = 241
PLAN = 720
SMALL = 384
OVERSAMPLING = 3
SNOW = "#f1e9e2"
SNOW_RGB = (241, 233, 226)
OCHRE = "#e08e47"

CUT_WIDTH = 1200
"""Units across the profile's drawing: 100 are 1 km."""
COLUMN_STEP = 50

SHEET = 1440
"""Units across a drawing of contour lines."""
CONTOUR_STEPS = (20, 25, 50, 100, 200)
CONTOURS_WANTED = 22
SHORTEST_CONTOUR = 14
"""Points under which a line is a speck."""


def longitude_scale(latitude):
    return METERS_PER_DEGREE * math.cos(math.radians(latitude))


def fetch_json(url):
    with urllib.request.urlopen(url, timeout=30) as response:
        return json.load(response)


def tiles_around(latitude, longitude):
    reach = HALF * 1.45
    north = reach / METERS_PER_DEGREE
    east = reach / longitude_scale(latitude)

    def tile(lat, lon):
        mercator = math.atanh(math.sin(math.radians(lat))) / (2 * math.pi)
        return int((lon + 180) / 360 * TILES_ACROSS), int((0.5 - mercator) * TILES_ACROSS)

    left, top = tile(latitude + north, longitude - east)
    right, bottom = tile(latitude - north, longitude + east)
    return {(x, y) for x in range(left, right + 1) for y in range(top, bottom + 1)}


def download(directory, tile):
    path = directory / f"{tile[0]}_{tile[1]}.webp"
    if path.exists():
        return
    request = urllib.request.Request(
        f"{TILES_URL}/{tile[0]}/{tile[1]}.webp", headers={"User-Agent": "relief-drawings/1.0"}
    )
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=30) as response:
                path.write_bytes(response.read())
            return
        except urllib.error.HTTPError as error:
            # Open sea has no tile, and is drawn as height zero.
            if error.code == 404:
                return
            if attempt == 2:
                raise
        except OSError:
            if attempt == 2:
                raise
        time.sleep(1)


def heights(directory, latitude, longitude, east, north):
    """Elevations, bilinear, at arrays of offsets in meters from a place."""
    lat = latitude + north / METERS_PER_DEGREE
    lon = longitude + east / longitude_scale(latitude)
    mercator = np.arctanh(np.sin(np.radians(lat))) / (2 * math.pi)
    px = (lon + 180) / 360 * TILES_ACROSS * TILE - 0.5
    py = (0.5 - mercator) * TILES_ACROSS * TILE - 0.5
    ix, iy = np.floor(px).astype(int), np.floor(py).astype(int)
    fx, fy = px - ix, py - iy
    x0, x1, y0, y1 = ix.min(), ix.max() + 1, iy.min(), iy.max() + 1
    ground = np.zeros((y1 - y0 + 1, x1 - x0 + 1))
    for tx in range(x0 // TILE, x1 // TILE + 1):
        for ty in range(y0 // TILE, y1 // TILE + 1):
            path = directory / f"{tx}_{ty}.webp"
            if not path.exists():
                continue
            rgb = np.asarray(Image.open(path).convert("RGB")).astype(float)
            terrarium = rgb[..., 0] * 256 + rgb[..., 1] + rgb[..., 2] / 256 - 32768
            left, top = tx * TILE, ty * TILE
            ax0, ax1 = max(left, x0), min(left + TILE - 1, x1)
            ay0, ay1 = max(top, y0), min(top + TILE - 1, y1)
            if ax0 > ax1 or ay0 > ay1:
                continue
            ground[ay0 - y0 : ay1 - y0 + 1, ax0 - x0 : ax1 - x0 + 1] = terrarium[
                ay0 - top : ay1 - top + 1, ax0 - left : ax1 - left + 1
            ]
    i, j = iy - y0, ix - x0
    return (
        ground[i, j] * (1 - fx) * (1 - fy)
        + ground[i, j + 1] * fx * (1 - fy)
        + ground[i + 1, j] * (1 - fx) * fy
        + ground[i + 1, j + 1] * fx * fy
    )


def summit_of(directory, latitude, longitude):
    offsets = np.linspace(-SUMMIT_REACH, SUMMIT_REACH, 81)
    east, north = np.meshgrid(offsets, offsets)
    near = heights(directory, latitude, longitude, east, north) * (
        np.hypot(east, north) <= SUMMIT_REACH
    )
    i, j = np.unravel_index(near.argmax(), near.shape)
    latitude += offsets[i] / METERS_PER_DEGREE
    longitude += offsets[j] / longitude_scale(latitude)
    return latitude, longitude


def smooth(grid, passes):
    for _ in range(passes):
        p = np.pad(grid, 1, mode="edge")
        sides = p[:-2, 1:-1] + p[2:, 1:-1] + p[1:-1, :-2] + p[1:-1, 2:]
        corners = p[:-2, :-2] + p[:-2, 2:] + p[2:, :-2] + p[2:, 2:]
        grid = (p[1:-1, 1:-1] * 4 + 2 * sides + corners) / 16
    return grid


# Which two sides of a cell a contour joins, by which of its corners are above the level.
CELL_SEGMENTS = {
    1: ["LB"],
    2: ["BR"],
    3: ["LR"],
    4: ["TR"],
    5: ["LT", "BR"],
    6: ["TB"],
    7: ["LT"],
    8: ["LT"],
    9: ["TB"],
    10: ["LB", "TR"],
    11: ["TR"],
    12: ["LR"],
    13: ["BR"],
    14: ["LB"],
}


def contours(grid, level):
    """The lines at one height, by marching squares, in the grid's coordinates."""

    def crossing(low, high):
        return (level - low) / (high - low) if low != high else 0

    above = grid >= level
    cells = above[:-1, :-1] * 8 + above[:-1, 1:] * 4 + above[1:, 1:] * 2 + above[1:, :-1] * 1
    neighbours, position = {}, {}
    rows, columns = np.nonzero((cells > 0) & (cells < 15))
    for y, x in zip(rows.tolist(), columns.tolist(), strict=True):
        a, b, c, d = grid[y, x], grid[y, x + 1], grid[y + 1, x + 1], grid[y + 1, x]
        sides = {
            "T": ((y, x, "h"), (x + crossing(a, b), y)),
            "R": ((y, x + 1, "v"), (x + 1, y + crossing(b, c))),
            "B": ((y + 1, x, "h"), (x + crossing(d, c), y + 1)),
            "L": ((y, x, "v"), (x, y + crossing(a, d))),
        }
        for first, second in CELL_SEGMENTS[int(cells[y, x])]:
            (p, p_at), (q, q_at) = sides[first], sides[second]
            position[p], position[q] = p_at, q_at
            neighbours.setdefault(p, []).append(q)
            neighbours.setdefault(q, []).append(p)

    seen, lines = set(), []
    for start in [k for k, joined in neighbours.items() if len(joined) == 1] + list(neighbours):
        if start in seen:
            continue
        line, current = [start], start
        seen.add(start)
        while ahead := [k for k in neighbours[current] if k not in seen]:
            current = ahead[0]
            seen.add(current)
            line.append(current)
        if len(line) > 2 and start in neighbours[current]:
            line.append(start)
        if len(line) > 5:
            lines.append([position[k] for k in line])
    return lines


def draw_plan(grid, span=2 * HALF, size=PLAN):
    """Hachures as an engraver lays them: down the steepest slope, one row under another, thicker
    where it is steeper and brighter where it faces the light from the north-west."""
    ground = smooth(grid, 2)
    top, bottom = ground.max(), ground.min()
    last = len(grid) - 1
    gy, gx = np.gradient(ground, span / last)
    side = size * OVERSAMPLING
    image = Image.new("L", (side, side), 0)
    draw = ImageDraw.Draw(image)
    unit = side / last
    random = np.random.default_rng(7)
    row = max(14, (grid.max() - grid.min()) / 46)

    def at(values, x, y):
        i, j = min(max(int(y), 0), last - 1), min(max(int(x), 0), last - 1)
        fx, fy = x - j, y - i
        upper = values[i, j] * (1 - fx) + values[i, j + 1] * fx
        lower = values[i + 1, j] * (1 - fx) + values[i + 1, j + 1] * fx
        return upper * (1 - fy) + lower * fy

    def descend(x, y, floor):
        points = [(x, y)]
        for _ in range(60):
            east, south = at(gx, x, y), at(gy, x, y)
            slope = math.hypot(east, south)
            if slope < 0.03:
                break
            x -= east / slope * 0.22
            y -= south / slope * 0.22
            if not (0 <= x <= last and 0 <= y <= last):
                break
            points.append((x, y))
            if at(ground, x, y) <= floor or len(points) * 0.22 > 5.5:
                break
        return points

    def stroke(points, weight):
        east, south = at(gx, *points[0]), at(gy, *points[0])
        slope = math.hypot(east, south) or 1
        lit = (-east / slope) * -0.7 + (-south / slope) * -0.7
        width = (0.5 + 1.7 * weight) * (0.8 + 0.45 * lit) * OVERSAMPLING * 0.62 * 0.86
        tone = 0.30 + 0.42 * weight + 0.52 * lit * (0.35 + 0.65 * weight)
        left, right = [], []
        end = len(points) - 1
        for i, (x, y) in enumerate(points):
            ahead, behind = points[min(i + 1, end)], points[max(i - 1, 0)]
            dx, dy = ahead[0] - behind[0], ahead[1] - behind[1]
            length = math.hypot(dx, dy) or 1
            half = width * (1 - 0.72 * i / end) / 2
            left.append((x * unit - dy / length * half, y * unit + dx / length * half))
            right.append((x * unit + dy / length * half, y * unit - dx / length * half))
        draw.polygon(left + right[::-1], fill=int(255 * min(1, max(0.16, tone))))

    level = top - row * 0.35
    while level > bottom:
        for line in contours(ground, level):
            points = np.array(line)
            steps = np.hypot(*np.diff(points, axis=0).T)
            along = np.concatenate([[0], np.cumsum(steps)])
            place = random.random() * 0.6
            while place < along[-1]:
                i = min(np.searchsorted(along, place, "right") - 1, len(points) - 2)
                share = (place - along[i]) / max(steps[i], 1e-9)
                x, y = points[i] + (points[i + 1] - points[i]) * share
                slope = math.hypot(at(gx, x, y), at(gy, x, y))
                weight = min(slope / 1.15, 1)
                place += 1.02 - 0.42 * weight + 0.12 * random.random()
                if slope < 0.07:
                    continue
                floor = at(ground, x, y) - row * (0.7 + 0.75 * random.random())
                strand = descend(x, y, floor)
                if len(strand) >= 3:
                    stroke(strand, weight)
        level -= row

    ink = np.asarray(image.resize((size, size), Image.LANCZOS)).astype(float)[..., None] / 255
    return Image.fromarray((ink * np.array(SNOW_RGB)).round().astype("uint8"))


def simplify(points, tolerance):
    points = np.array(points)
    keep = np.zeros(len(points), bool)
    keep[0] = keep[-1] = True
    spans = [(0, len(points) - 1)]
    while spans:
        a, b = spans.pop()
        if b <= a + 1:
            continue
        chord = points[b] - points[a]
        length = math.hypot(*chord)
        inner = points[a + 1 : b] - points[a]
        away = np.abs(chord[0] * inner[:, 1] - chord[1] * inner[:, 0]) / length
        i = int(away.argmax())
        if away[i] > tolerance:
            middle = a + 1 + i
            keep[middle] = True
            spans += [(a, middle), (middle, b)]
    return points[keep]


def pen_strokes(line, scale, tolerance=1.1):
    """A line as whole steps from one point to the next. A closed one is simplified in two halves,
    since it has no chord to be measured against."""
    points = np.array(line) * scale
    if (points[0] == points[-1]).all():
        middle = len(points) // 2
        halves = points[: middle + 1], points[middle:]
        points = np.concatenate([simplify(half, tolerance) for half in halves])
    else:
        points = simplify(points, tolerance)
    points = np.round(points).astype(int)
    steps = [f"{x} {y}" for x, y in np.diff(points, axis=0) if x or y]
    if len(steps) < 3:
        return ""
    return f"M{points[0][0]} {points[0][1]}l{' '.join(steps)}".replace(" -", "-")


def contour_sheet(fine, heavy):
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SHEET} {SHEET}" fill="none" '
        f'stroke="{SNOW}" stroke-linejoin="round">'
        f'<path d="{fine}" stroke-width="1.5" stroke-opacity=".5"/>'
        f'<path d="{heavy}" stroke-width="2.6" stroke-opacity=".85"/></svg>'
    )


def draw_contours(grid):
    """About as many lines on a low mountain as on a high one, so the interval is each one's own."""
    ground = smooth(grid, 3)
    top, bottom = ground.max(), ground.min()
    step = min(CONTOUR_STEPS, key=lambda step: abs((top - bottom) / step - CONTOURS_WANTED))
    fine, heavy = [], []
    for level in range(math.ceil(bottom / step), math.floor(top / step) + 1):
        for line in contours(ground, level * step):
            if len(line) > SHORTEST_CONTOUR:
                strokes = pen_strokes(line, SHEET / (len(grid) - 1))
                (fine if level % 5 else heavy).append(strokes)
    return contour_sheet("".join(fine), "".join(heavy))


def path_data(points):
    return "M" + "L".join(f"{x:.1f} {y:.1f}" for x, y in points)


def short(value):
    return f"{round(float(value), 1):g}"


def draw_columns(line, box_height, base):
    """The outline over verticals that start at the summit, fading toward the ground."""
    first = CUT_WIDTH / 2 % COLUMN_STEP or COLUMN_STEP
    columns = "".join(f"M{x:g} 0V{short(base)}" for x in np.arange(first, CUT_WIDTH, COLUMN_STEP))
    fade = (
        f'<linearGradient id="f" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" '
        f'y2="{short(base)}"><stop stop-color="{SNOW}" stop-opacity=".34"/>'
        f'<stop offset="1" stop-color="{SNOW}" stop-opacity=".1"/></linearGradient>'
    )
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -8 {CUT_WIDTH} {box_height:.1f}" '
        f'fill="none" stroke-linejoin="round"><defs><path d="{line}" id="l"/>'
        f'<clipPath id="g"><path d="{line}V{short(base)}H0Z"/></clipPath></defs>'
        f'<defs>{fade}</defs><g clip-path="url(#g)">'
        f'<path d="{columns}" stroke="url(#f)" stroke-width="3"/></g>'
        f'<path d="M0 {short(base - 1.5)}H{CUT_WIDTH}" stroke="{SNOW}" stroke-width="3" '
        f'stroke-opacity="0.24"/>'
        f'<use href="#l" stroke="{OCHRE}" stroke-width="5.5"/></svg>'
    )


def cut(directory, latitude, longitude):
    along = np.linspace(-HALF, HALF, 481)
    ground = heights(directory, latitude, longitude, along[None], (along * 0)[None])[0]
    ground = np.convolve(np.pad(ground, 1, mode="edge"), [0.25, 0.5, 0.25], "valid")
    scale = CUT_WIDTH / (2 * HALF)
    top = ground.max()
    base = math.floor((ground.min() - 60) / 100) * 100
    height = (top - base) * scale
    x, y = (along + HALF) * scale, (top - ground) * scale
    line = path_data(simplify(np.stack([x, y], 1), 0.35))
    box_height = float(f"{height + 8:.1f}")
    # The page's own copy, for lists, is a tenth of the size and carries a tenth of the detail.
    profile = {
        "line": path_data(simplify(np.stack([x / 10, y / 10], 1), 0.3)),
        "height": round(float(height / 10), 1),
        "summit": round(float((top - ground[240]) * scale / 3), 1),
    }
    return draw_columns(line, box_height, box_height - 8), profile


def draw(tiles, out, place):
    slug, latitude, longitude = place
    latitude, longitude = summit_of(tiles, latitude, longitude)
    axis = np.linspace(-HALF, HALF, SAMPLES)
    east, north = np.meshgrid(axis, -axis)
    ground = heights(tiles, latitude, longitude, east, north)
    plan = draw_plan(ground)
    plan.save(out / "plan" / f"{slug}.avif", quality=44, speed=4)
    small = plan.resize((SMALL, SMALL), Image.LANCZOS)
    small.save(out / "small" / f"{slug}.avif", quality=46, speed=4)
    (out / "contours" / f"{slug}.svg").write_text(draw_contours(ground))
    columns, profile = cut(tiles, latitude, longitude)
    (out / "columns" / f"{slug}.svg").write_text(columns)
    return slug, profile


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--api", default="http://localhost:8000", help="origin of the public API")
    parser.add_argument("--tiles", type=Path, default=Path(tempfile.gettempdir()) / "relief-tiles")
    parser.add_argument("--out", type=Path, default=WEB / "public/relief/v1")
    parser.add_argument("--profiles", type=Path, default=WEB / "src/relief/profiles.json")
    parser.add_argument("slugs", nargs="*")
    options = parser.parse_args()

    index = fetch_json(f"{options.api}/api/v1/mountains")["mountains"]
    places = {
        m["slug"]: (m["slug"], m["coordinates"]["latitude"], m["coordinates"]["longitude"])
        for m in index
    }
    if unknown := set(options.slugs) - places.keys():
        parser.error(f"not in the catalog: {', '.join(sorted(unknown))}")
    chosen = [places[slug] for slug in options.slugs or places]

    options.tiles.mkdir(parents=True, exist_ok=True)
    for kind in ("plan", "small", "contours", "columns"):
        (options.out / kind).mkdir(parents=True, exist_ok=True)
    needed = set().union(*(tiles_around(*place[1:]) for place in chosen))
    with ThreadPoolExecutor(6) as pool:
        list(pool.map(partial(download, options.tiles), sorted(needed)))
    with ProcessPoolExecutor() as pool:
        drawn = dict(pool.map(partial(draw, options.tiles, options.out), chosen))

    known = json.loads(options.profiles.read_text()) if options.profiles.exists() else {}
    merged = dict(sorted((known | drawn).items()))
    options.profiles.write_text(json.dumps(merged, indent="\t", ensure_ascii=False) + "\n")
    print(f"{len(drawn)} drawn, {len(merged)} in {options.profiles.name}")


if __name__ == "__main__":
    main()
