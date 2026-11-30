import { describe, expect, it, vi } from 'vitest';
import {
	SURROUNDINGS_MAX_ZOOM_OUT,
	SURROUNDINGS_ZOOM_FLOOR,
	selectSurroundings,
	surroundingsPadding,
	unwrapLongitude,
	type FitBounds,
	type SurroundingsNeighbour
} from './surroundings';
import { summitZoom, type MapViewport } from './summitView';
import { mercatorFit } from './test-support/mercatorFit';

const DESKTOP: MapViewport = { width: 922, height: 687 };
const WIDE: MapViewport = { width: 1280, height: 720 };
const PHONE: MapViewport = { width: 390, height: 520 };

interface Place {
	slug: string;
	latitude: number;
	longitude: number;
}

const FITZ_ROY: Place = { slug: 'fitz-roy', latitude: -49.2712, longitude: -73.0432 };
const CERRO_TORRE: Place = { slug: 'cerro-torre', latitude: -49.2906, longitude: -73.099 };
const EIGER: Place = { slug: 'eiger', latitude: 46.5776, longitude: 8.0055 };
const MATTERHORN: Place = { slug: 'matterhorn', latitude: 45.9764, longitude: 7.6586 };
const MONT_BLANC: Place = { slug: 'mont-blanc', latitude: 45.8327, longitude: 6.8652 };
const TRIGLAV: Place = { slug: 'triglav', latitude: 46.3783, longitude: 13.8366 };
const KENYA: Place = { slug: 'mount-kenya', latitude: -0.1527, longitude: 37.3092 };
const KILIMANJARO: Place = { slug: 'kilimanjaro', latitude: -3.0764, longitude: 37.354 };
const VINSON: Place = { slug: 'vinson-massif', latitude: -78.5254, longitude: -85.6174 };
const TYREE: Place = { slug: 'mount-tyree', latitude: -78.4, longitude: -85.9167 };

const EARTH_RADIUS_KM = 6371.0088;

function distanceKm(a: Place, b: Place): number {
	const rad = (degrees: number) => (degrees * Math.PI) / 180;
	const h =
		Math.sin(rad(b.latitude - a.latitude) / 2) ** 2 +
		Math.cos(rad(a.latitude)) *
			Math.cos(rad(b.latitude)) *
			Math.sin(rad(b.longitude - a.longitude) / 2) ** 2;

	return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

function neighbour(
	of: Place,
	place: Place,
	distance = distanceKm(of, place)
): SurroundingsNeighbour {
	return {
		slug: place.slug,
		coordinates: { latitude: place.latitude, longitude: place.longitude },
		distanceKm: distance
	};
}

function frame(summit: Place, others: readonly Place[], viewport: MapViewport) {
	return selectSurroundings(
		summit,
		others.map((place) => neighbour(summit, place)),
		viewport,
		mercatorFit(viewport)
	);
}

describe('unwrapLongitude', () => {
	it('keeps a longitude already within half a turn of the reference', () => {
		expect(unwrapLongitude(8.0055, 6.8652)).toBeCloseTo(8.0055, 10);
		expect(unwrapLongitude(-73.1, -73.04)).toBeCloseTo(-73.1, 10);
	});

	it('brings a longitude across the antimeridian next to the reference', () => {
		expect(unwrapLongitude(-179.9, 179.9)).toBeCloseTo(180.1, 10);
		expect(unwrapLongitude(179.9, -179.9)).toBeCloseTo(-180.1, 10);
	});

	it('takes the nearer way round for a difference of more than half a turn', () => {
		expect(unwrapLongitude(170, -170)).toBeCloseTo(-190, 10);
		expect(unwrapLongitude(0, 270)).toBeCloseTo(360, 10);
	});
});

describe('surroundingsPadding', () => {
	it('keeps more room above and below than a thin frame would, and grows with the map', () => {
		const small = surroundingsPadding({ width: 390, height: 520 });
		const large = surroundingsPadding({ width: 1280, height: 720 });

		expect(small).toEqual({ top: 83, right: 64, bottom: 83, left: 64 });
		expect(large).toEqual({ top: 115, right: 144, bottom: 115, left: 144 });
	});

	it('is symmetric between the two sides', () => {
		const padding = surroundingsPadding(DESKTOP);

		expect(padding.left).toBe(padding.right);
	});

	it('never takes more than 30% of a side, so a small map keeps something to frame in', () => {
		for (const viewport of [
			{ width: 320, height: 240 },
			{ width: 200, height: 150 }
		]) {
			const { top, right, bottom, left } = surroundingsPadding(viewport);

			expect(left + right).toBeLessThanOrEqual(viewport.width * 0.6 + 2);
			expect(top + bottom).toBeLessThanOrEqual(viewport.height * 0.6 + 2);
		}
	});
});

describe('selectSurroundings', () => {
	it('has nothing to frame without neighbours', () => {
		expect(frame(EIGER, [], DESKTOP)).toBeUndefined();
	});

	it('frames two summits a few kilometres apart without closing in on them', () => {
		const framing = frame(FITZ_ROY, [CERRO_TORRE], DESKTOP);

		expect(framing?.included).toEqual(['cerro-torre']);
		expect(framing?.zoom).toBe(summitZoom(FITZ_ROY.latitude, DESKTOP));
		expect(framing?.center[0]).toBeGreaterThan(CERRO_TORRE.longitude);
		expect(framing?.center[0]).toBeLessThan(FITZ_ROY.longitude);
	});

	it('does the same on a phone, where the pair still fits at the opening zoom', () => {
		const framing = frame(FITZ_ROY, [CERRO_TORRE], PHONE);

		expect(framing?.included).toEqual(['cerro-torre']);
		expect(framing?.zoom).toBe(summitZoom(FITZ_ROY.latitude, PHONE));
	});

	it('takes the neighbours that fit and stops at the first that does not', () => {
		const framing = frame(EIGER, [MATTERHORN, MONT_BLANC, TRIGLAV], WIDE);

		expect(framing?.included).toEqual(['matterhorn']);
		expect(framing!.zoom).toBeGreaterThanOrEqual(SURROUNDINGS_ZOOM_FLOOR);
		expect(framing!.zoom).toBeLessThan(summitZoom(EIGER.latitude, WIDE) - 2);
	});

	it('offers nothing on a phone, where a summit 72 km away would need a regional overview', () => {
		expect(frame(EIGER, [MATTERHORN, MONT_BLANC, TRIGLAV], PHONE)).toBeUndefined();
	});

	it('never gives a continent-scale frame for two mountains hundreds of kilometres apart', () => {
		for (const viewport of [PHONE, DESKTOP, WIDE, { width: 1920, height: 1080 }]) {
			expect(frame(KENYA, [KILIMANJARO], viewport), `${viewport.width}`).toBeUndefined();
		}
	});

	it('frames a close pair at a high latitude, where Mercator stretches the distance', () => {
		const framing = frame(VINSON, [TYREE], DESKTOP);

		expect(framing?.included).toEqual(['mount-tyree']);
		expect(framing!.zoom).toBeGreaterThanOrEqual(SURROUNDINGS_ZOOM_FLOOR);
		expect(framing!.zoom).toBeLessThanOrEqual(summitZoom(VINSON.latitude, DESKTOP));
	});

	it('walks the neighbours by distance, whatever the order they arrive in', () => {
		const near = neighbour(EIGER, MATTERHORN, 10);
		const far = neighbour(EIGER, TRIGLAV, 50);
		const fit = mercatorFit(WIDE);

		const forward = selectSurroundings(EIGER, [near, far], WIDE, fit);
		const reversed = selectSurroundings(EIGER, [far, near], WIDE, fit);

		expect(forward).toEqual(reversed);
		expect(forward?.included).toEqual(['matterhorn']);
	});

	it('does not skip a closer summit that does not fit for a farther one that would', () => {
		const wide = neighbour(EIGER, TRIGLAV, 10);
		const close = neighbour(EIGER, MATTERHORN, 20);

		expect(selectSurroundings(EIGER, [wide, close], WIDE, mercatorFit(WIDE))).toBeUndefined();
	});

	it('orders equal distances by slug so the answer never depends on the input order', () => {
		const a = { ...neighbour(EIGER, MATTERHORN, 30), slug: 'a' };
		const b = { ...neighbour(EIGER, MATTERHORN, 30), slug: 'b' };
		const fit = mercatorFit(WIDE);

		expect(selectSurroundings(EIGER, [b, a], WIDE, fit)?.included).toEqual(['a', 'b']);
	});

	it('asks for the summit and the neighbours taken so far, with the map-sized padding', () => {
		const fit = vi.fn<FitBounds>(mercatorFit(WIDE));

		selectSurroundings(
			EIGER,
			[MATTERHORN, MONT_BLANC].map((place) => neighbour(EIGER, place)),
			WIDE,
			fit
		);

		expect(fit).toHaveBeenCalledTimes(2);
		const [first, second] = fit.mock.calls.map(([bounds]) => bounds);
		expect(first!.west).toBeCloseTo(MATTERHORN.longitude, 10);
		expect(first!.south).toBe(MATTERHORN.latitude);
		expect(first!.east).toBe(EIGER.longitude);
		expect(first!.north).toBe(EIGER.latitude);
		expect(second!.west).toBeCloseTo(MONT_BLANC.longitude, 10);
		expect(second!.south).toBe(MONT_BLANC.latitude);
		expect(fit.mock.calls[0]![1]).toEqual(surroundingsPadding(WIDE));
	});

	it('is the same for the same mountain and map size', () => {
		expect(frame(EIGER, [MATTERHORN], WIDE)).toEqual(frame(EIGER, [MATTERHORN], WIDE));
	});

	it('depends on the map size, as the same ground fills a phone and a desktop differently', () => {
		expect(frame(MATTERHORN, [MONT_BLANC], DESKTOP)).toBeDefined();
		expect(frame(MATTERHORN, [MONT_BLANC], PHONE)).toBeUndefined();
	});

	it('is undefined when the renderer cannot fit the bounds', () => {
		expect(selectSurroundings(EIGER, [neighbour(EIGER, MATTERHORN)], WIDE, () => undefined)).toBe(
			undefined
		);
	});

	it('stops at a fit that has no finite zoom', () => {
		const fit: FitBounds = () => ({ center: [0, 0], zoom: Number.NaN });

		expect(selectSurroundings(EIGER, [neighbour(EIGER, MATTERHORN)], WIDE, fit)).toBeUndefined();
	});

	it('is undefined on a map that has no size yet', () => {
		const empty = { width: 0, height: 0 };

		expect(frame(EIGER, [MATTERHORN], empty)).toBeUndefined();
	});

	it('does not go below the zoom limits, nor opens closer than the summit does', () => {
		for (const viewport of [PHONE, DESKTOP, WIDE]) {
			const framing = frame(EIGER, [MATTERHORN, MONT_BLANC, TRIGLAV], viewport);
			if (!framing) continue;
			const opening = summitZoom(EIGER.latitude, viewport);

			expect(framing.zoom).toBeGreaterThanOrEqual(
				Math.max(SURROUNDINGS_ZOOM_FLOOR, opening - SURROUNDINGS_MAX_ZOOM_OUT)
			);
			expect(framing.zoom).toBeLessThanOrEqual(opening);
		}
	});

	it('holds the zoom-out to four levels from the opening zoom on a very large map', () => {
		const huge = { width: 4000, height: 3000 };
		const opening = summitZoom(0, huge);
		const origin: Place = { slug: 'origin', latitude: 0, longitude: 0 };
		const east = (kilometres: number): Place => ({
			slug: `east-${kilometres}`,
			latitude: 0,
			longitude: kilometres / 111.195
		});

		expect(opening).toBe(14);
		expect(frame(origin, [east(150)], huge)?.zoom).toBeGreaterThanOrEqual(opening - 4);
		expect(frame(origin, [east(400)], huge)).toBeUndefined();
	});

	describe('across the antimeridian', () => {
		const WEST_OF_LINE: Place = { slug: 'west', latitude: -16.8, longitude: 179.95 };
		const EAST_OF_LINE: Place = { slug: 'east', latitude: -16.85, longitude: -179.9 };

		it('frames summits either side of it as the neighbours they are', () => {
			const framing = frame(WEST_OF_LINE, [EAST_OF_LINE], DESKTOP);

			expect(framing?.included).toEqual(['east']);
			expect(framing!.center[0]).toBeGreaterThan(179.95);
			expect(framing!.center[0]).toBeLessThan(180.1);
			expect(framing!.zoom).toBeGreaterThan(11);
			expect(framing!.zoom).toBeLessThanOrEqual(summitZoom(WEST_OF_LINE.latitude, DESKTOP));
		});

		it('does the same seen from the other side', () => {
			const framing = frame(EAST_OF_LINE, [WEST_OF_LINE], DESKTOP);

			expect(framing?.included).toEqual(['west']);
			expect(framing!.center[0]).toBeLessThan(-179.9);
			expect(framing!.center[0]).toBeGreaterThan(-180.1);
		});

		it('hands the renderer bounds that run past 180 instead of spanning the world', () => {
			const fit = vi.fn<FitBounds>(mercatorFit(DESKTOP));

			selectSurroundings(WEST_OF_LINE, [neighbour(WEST_OF_LINE, EAST_OF_LINE)], DESKTOP, fit);

			expect(fit.mock.calls[0]![0].west).toBe(179.95);
			expect(fit.mock.calls[0]![0].east).toBeCloseTo(180.1, 10);
		});
	});

	describe('at the latitude limits', () => {
		const NORTH: Place = { slug: 'north', latitude: 84.9, longitude: 10 };

		it('leaves out a neighbour beyond what Mercator can draw, and keeps the others', () => {
			const pole: Place = { slug: 'pole', latitude: 89.9, longitude: 10 };
			const framing = frame(NORTH, [pole, { ...NORTH, slug: 'beside', longitude: 10.5 }], DESKTOP);

			expect(framing?.included).toEqual(['beside']);
		});

		it('has no frame for a summit the map cannot show', () => {
			const pole: Place = { slug: 'pole', latitude: 89.9, longitude: 10 };

			expect(frame(pole, [NORTH], DESKTOP)).toBeUndefined();
		});

		it('ignores a neighbour whose coordinates are not finite', () => {
			const broken: Place = { slug: 'broken', latitude: Number.NaN, longitude: 0 };

			expect(frame(EIGER, [broken], DESKTOP)).toBeUndefined();
		});
	});
});
