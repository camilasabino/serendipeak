import type { Coordinates } from '../../api/contract';
import { normalizeCoordinates } from '../coordinates';

/**
 * The one zoom every lookup samples, whatever the map shows. Mapterhorn's planet archive holds
 * zoom 0 to 12 everywhere there is land; finer levels exist only for regions with their own survey
 * data, so asking for them would answer for some mountains and 404 for others. At 512 pixels a
 * tile cell is about 19 m wide at the equator and 13 m at 46° of latitude, finer than the 30 m the
 * global source resolves.
 */
export const ELEVATION_ZOOM = 12;

export const TILE_SIZE = 512;

/** Web Mercator's northern and southern limit; the tiles end there. */
const MAX_MERCATOR_LATITUDE = 85.0511287798066;

/**
 * What a decoded pixel may be and still be believed. The lowest dry land (the Dead Sea shore) is a
 * little above -430 m and the highest summit a little under 8,850 m; a pixel outside this is
 * corrupt data, not terrain. Missing data is never a zero.
 */
const MIN_PLAUSIBLE_METERS = -1000;
const MAX_PLAUSIBLE_METERS = 9000;

const OPAQUE = 255;

/** A decoded tile: RGBA, row by row, `TILE_SIZE` pixels on a side. */
export interface TilePixels {
	readonly data: Uint8ClampedArray;
}

export interface TileAddress {
	z: number;
	x: number;
	y: number;
}

/** A place on a tile: its address and where in it, in pixels from the top left corner. */
export interface TileLocation extends TileAddress {
	column: number;
	row: number;
}

export function tileKey({ z, x, y }: TileAddress): string {
	return `${z}/${x}/${y}`;
}

/**
 * Where a place falls in the Web Mercator tile grid at the given zoom. Longitude is wrapped into
 * the world's one copy, so a place across the antimeridian lands in the tile column it belongs to.
 * Undefined for a place the grid does not hold: not finite, or past Mercator's latitude.
 */
export function locateOnTile(
	place: Coordinates,
	zoom: number = ELEVATION_ZOOM
): TileLocation | undefined {
	const point = normalizeCoordinates(place);
	if (point === undefined || Math.abs(point.latitude) > MAX_MERCATOR_LATITUDE) {
		return undefined;
	}
	const tiles = 2 ** zoom;
	const worldX = ((point.longitude + 180) / 360) * tiles;
	const sine = Math.sin((point.latitude * Math.PI) / 180);
	const worldY = (0.5 - Math.atanh(sine) / (2 * Math.PI)) * tiles;
	// Rounding at the grid's last edge can reach the tile count itself; the edge belongs to the last tile.
	const x = Math.min(tiles - 1, Math.floor(worldX));
	const y = Math.min(tiles - 1, Math.max(0, Math.floor(worldY)));

	return {
		z: zoom,
		x,
		y,
		column: (worldX - x) * TILE_SIZE,
		row: (worldY - y) * TILE_SIZE
	};
}

/** Terrarium's meters: `(red × 256 + green + blue / 256) − 32768`. */
export function decodeTerrarium(red: number, green: number, blue: number): number {
	return red * 256 + green + blue / 256 - 32768;
}

/**
 * The terrain height at a position within a tile, bilinear between the four cells whose centres
 * surround it. Next to a tile's edge the missing neighbours repeat the edge cell, which moves the
 * answer by at most a cell. Undefined if any of the four is transparent or implausible, so a gap in
 * the data is reported as one and never smoothed into a number.
 */
export function sampleElevation(
	pixels: TilePixels,
	column: number,
	row: number
): number | undefined {
	const left = column - 0.5;
	const top = row - 0.5;
	const x = Math.floor(left);
	const y = Math.floor(top);
	const across = left - x;
	const down = top - y;
	const topLeft = cellMeters(pixels, x, y);
	const topRight = cellMeters(pixels, x + 1, y);
	const bottomLeft = cellMeters(pixels, x, y + 1);
	const bottomRight = cellMeters(pixels, x + 1, y + 1);
	if (
		topLeft === undefined ||
		topRight === undefined ||
		bottomLeft === undefined ||
		bottomRight === undefined
	) {
		return undefined;
	}
	const above = topLeft * (1 - across) + topRight * across;
	const below = bottomLeft * (1 - across) + bottomRight * across;

	return above * (1 - down) + below * down;
}

function cellMeters(pixels: TilePixels, x: number, y: number): number | undefined {
	const index = (clamp(y) * TILE_SIZE + clamp(x)) * 4;
	const { data } = pixels;
	if (data[index + 3] !== OPAQUE) {
		return undefined;
	}
	const meters = decodeTerrarium(data[index]!, data[index + 1]!, data[index + 2]!);

	return meters >= MIN_PLAUSIBLE_METERS && meters <= MAX_PLAUSIBLE_METERS ? meters : undefined;
}

function clamp(cell: number): number {
	return Math.min(TILE_SIZE - 1, Math.max(0, cell));
}
