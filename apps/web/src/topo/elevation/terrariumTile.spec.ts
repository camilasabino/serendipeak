import { describe, expect, it } from 'vitest';
import { setCell, terrariumBytes, tileOf } from '../test-support/terrariumPixels';
import {
	decodeTerrarium,
	ELEVATION_ZOOM,
	locateOnTile,
	sampleElevation,
	TILE_SIZE,
	tileKey
} from './terrariumTile';

const MATTERHORN = { latitude: 45.97639, longitude: 7.65861 };

describe('locateOnTile', () => {
	it('samples at zoom 12, whatever the map shows', () => {
		expect(ELEVATION_ZOOM).toBe(12);
		expect(locateOnTile(MATTERHORN)!.z).toBe(12);
	});

	it('finds the tile of a known summit', () => {
		const location = locateOnTile(MATTERHORN)!;

		expect(tileKey(location)).toBe('12/2135/1457');
		expect(location.column).toBeGreaterThanOrEqual(0);
		expect(location.column).toBeLessThan(TILE_SIZE);
		expect(location.row).toBeGreaterThanOrEqual(0);
		expect(location.row).toBeLessThan(TILE_SIZE);
	});

	it('puts the origin of the grid at the top left of the middle tile', () => {
		expect(locateOnTile({ latitude: 0, longitude: 0 })).toEqual({
			z: 12,
			x: 2048,
			y: 2048,
			column: 0,
			row: 0
		});
	});

	it('places a position within its tile in pixels, from the tile corner', () => {
		// A quarter of a 512 px tile east of the origin: 360 / 4096 / 4 degrees.
		const location = locateOnTile({ latitude: 0, longitude: 360 / 4096 / 4 })!;

		expect(location.x).toBe(2048);
		expect(location.column).toBeCloseTo(128, 6);
	});

	it('counts rows downward, so the north of a tile is its top', () => {
		const north = locateOnTile({ latitude: 0.001, longitude: 0 })!;
		const south = locateOnTile({ latitude: -0.001, longitude: 0 })!;

		expect(north.y).toBe(2047);
		expect(south.y).toBe(2048);
		expect(north.row).toBeGreaterThan(500);
		expect(south.row).toBeLessThan(12);
	});

	it.each([
		[180, -180],
		[190, -170],
		[-190, 170],
		[540, -180]
	])('wraps a longitude of %s to the one the map holds, %s', (longitude, held) => {
		const wrapped = locateOnTile({ latitude: 10, longitude })!;
		const direct = locateOnTile({ latitude: 10, longitude: held })!;

		expect(wrapped).toEqual(direct);
	});

	it('keeps both sides of the antimeridian in the grid, in the first and last columns', () => {
		expect(locateOnTile({ latitude: 0, longitude: -180 })!.x).toBe(0);
		expect(locateOnTile({ latitude: 0, longitude: 179.9999999 })!.x).toBe(4095);
	});

	it('never leaves the grid, even where rounding reaches its last edge', () => {
		const edge = locateOnTile({ latitude: 0, longitude: 180 - Number.EPSILON * 180 })!;

		expect(edge.x).toBeLessThanOrEqual(4095);
		expect(edge.column).toBeLessThanOrEqual(TILE_SIZE);
	});

	it('holds the whole of Web Mercator and nothing past it', () => {
		expect(locateOnTile({ latitude: 85.05112, longitude: 0 })!.y).toBe(0);
		expect(locateOnTile({ latitude: -85.05112, longitude: 0 })!.y).toBe(4095);
		expect(locateOnTile({ latitude: 85.0512, longitude: 0 })).toBeUndefined();
		expect(locateOnTile({ latitude: -85.0512, longitude: 0 })).toBeUndefined();
		expect(locateOnTile({ latitude: 90, longitude: 0 })).toBeUndefined();
	});

	it.each([
		[Number.NaN, 0],
		[0, Number.NaN],
		[Number.POSITIVE_INFINITY, 0],
		[0, Number.NEGATIVE_INFINITY],
		[91, 0]
	])('holds no place at latitude %s, longitude %s', (latitude, longitude) => {
		expect(locateOnTile({ latitude, longitude })).toBeUndefined();
	});
});

describe('decodeTerrarium', () => {
	it('is red × 256 + green + blue / 256, less 32768', () => {
		expect(decodeTerrarium(128, 0, 0)).toBe(0);
		expect(decodeTerrarium(128, 1, 0)).toBe(1);
		expect(decodeTerrarium(128, 0, 128)).toBe(0.5);
		expect(decodeTerrarium(127, 255, 255)).toBeCloseTo(-1 / 256, 10);
	});

	it('reads a summit as published tiles carry it', () => {
		// The bytes of a pixel on the Matterhorn at zoom 12: 4,468.5 m.
		expect(decodeTerrarium(145, 116, 128)).toBe(4468.5);
	});

	it('reads the lowest dry land as a negative height', () => {
		expect(decodeTerrarium(...terrariumBytes(-432))).toBe(-432);
	});

	it('round-trips through the bytes a test tile is made of', () => {
		for (const meters of [-85.5, 0, 372, 4468.5, 8848.86]) {
			expect(decodeTerrarium(...terrariumBytes(meters))).toBeCloseTo(meters, 2);
		}
	});
});

describe('sampleElevation', () => {
	it('reads a cell from its centre exactly', () => {
		const pixels = tileOf((x) => 1000 + x);

		expect(sampleElevation(pixels, 100.5, 40.5)).toBeCloseTo(1100, 6);
	});

	it('is bilinear between the four cells around a position', () => {
		const pixels = tileOf((x, y) => (x === 10 && y === 10 ? 100 : x === 11 && y === 10 ? 200 : 0));

		// Halfway between cells (10, 10) and (11, 10) along the top, on the row of their centres.
		expect(sampleElevation(pixels, 11, 10.5)).toBeCloseTo(150, 6);
		// Halfway between rows, the other two corners being 0.
		expect(sampleElevation(pixels, 11, 11)).toBeCloseTo(75, 6);
	});

	it('repeats the edge cell where a tile ends, instead of reading past it', () => {
		const pixels = tileOf((x) => (x === 0 ? 500 : 900));

		expect(sampleElevation(pixels, 0, 200)).toBeCloseTo(500, 6);
		expect(sampleElevation(pixels, 0.25, 0)).toBeCloseTo(500, 6);
		expect(sampleElevation(pixels, TILE_SIZE, TILE_SIZE)).toBeCloseTo(900, 6);
	});

	it('reads a negative height as it is', () => {
		expect(
			sampleElevation(
				tileOf(() => -85.5),
				256,
				256
			)
		).toBeCloseTo(-85.5, 6);
	});

	it('reports a transparent cell as missing data, never as zero', () => {
		const pixels = tileOf(() => 1200);
		pixels.data[(50 * TILE_SIZE + 50) * 4 + 3] = 0;

		expect(sampleElevation(pixels, 50.5, 50.5)).toBeUndefined();
		// A neighbour of the gap reads it too, since it is one of the four.
		expect(sampleElevation(pixels, 51, 51)).toBeUndefined();
		expect(sampleElevation(pixels, 60.5, 60.5)).toBeCloseTo(1200, 6);
	});

	it('reports a partly transparent cell as missing data', () => {
		const pixels = tileOf(() => 1200);
		pixels.data[(5 * TILE_SIZE + 5) * 4 + 3] = 254;

		expect(sampleElevation(pixels, 5.5, 5.5)).toBeUndefined();
	});

	it.each([-1500, 9500, 30000])('does not believe a cell of %s m', (meters) => {
		const pixels = tileOf(() => 1200);
		setCell(pixels, 20, 20, meters);

		expect(sampleElevation(pixels, 20.5, 20.5)).toBeUndefined();
		expect(sampleElevation(pixels, 25.5, 25.5)).toBeCloseTo(1200, 6);
	});

	it('believes the extremes the earth has', () => {
		expect(
			sampleElevation(
				tileOf(() => 8849),
				10,
				10
			)
		).toBeCloseTo(8849, 6);
		expect(
			sampleElevation(
				tileOf(() => -432),
				10,
				10
			)
		).toBeCloseTo(-432, 6);
	});
});
