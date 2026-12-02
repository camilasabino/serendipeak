import { describe, expect, it } from 'vitest';
import { ATLAS_VIEW } from '../../stage/globe/atlasView';
import {
	ATLAS_FRAMING_ZOOM_MAX,
	frameCamera,
	mercator,
	minZoomFor,
	overviewCamera,
	restingCamera,
	worldPixels,
	type AtlasCamera
} from './atlasMapFraming';

const DESKTOP = { width: 860, height: 640 };
const PHONE = { width: 390, height: 520 };

const place = (latitude: number, longitude: number) => ({ latitude, longitude });

/** Where a place falls on a stage under a camera, as the flat map projects it. */
function onStage(
	camera: AtlasCamera,
	target: { latitude: number; longitude: number },
	size: { width: number; height: number }
) {
	const world = worldPixels(camera.zoom);
	const centre = mercator(camera);
	const point = mercator(target);
	const across = ((((point.x - centre.x + 0.5) % 1) + 1) % 1) - 0.5;

	return { x: size.width / 2 + across * world, y: size.height / 2 + (point.y - centre.y) * world };
}

function expectAllInside(
	places: readonly { latitude: number; longitude: number }[],
	size: { width: number; height: number }
) {
	const camera = frameCamera(places, size)!;
	for (const target of places) {
		const { x, y } = onStage(camera, target, size);
		expect(x).toBeGreaterThanOrEqual(0);
		expect(x).toBeLessThanOrEqual(size.width);
		expect(y).toBeGreaterThanOrEqual(0);
		expect(y).toBeLessThanOrEqual(size.height);
	}

	return camera;
}

describe('overviewCamera', () => {
	it.each([
		['a tall stage', { width: 600, height: 900 }],
		['a phone', PHONE],
		['a short landscape stage', { width: 844, height: 260 }],
		['a very narrow stage', { width: 320, height: 300 }]
	])('shows one world on %s, with no ground missing above or below', (_name, size) => {
		const { zoom } = overviewCamera(size);

		expect(worldPixels(zoom)).toBeGreaterThanOrEqual(Math.max(size.width, size.height) - 1e-6);
		expect(zoom).toBeGreaterThanOrEqual(minZoomFor(size));
	});

	it.each([
		['a 1280×720 window', { width: 922, height: 607 }],
		['a 1920×1080 window', { width: 1562, height: 967 }]
	])('holds the outermost summits clear of the switch and the credit in %s', (_name, size) => {
		const camera = overviewCamera(size);

		const north = onStage(camera, place(67.9, camera.longitude), size);
		const south = onStage(camera, place(-78.5254, camera.longitude), size);
		expect(north.y).toBeGreaterThanOrEqual(60);
		expect(south.y).toBeLessThanOrEqual(size.height - 23);
		// Only a sliver of the world is shown twice, and the reader can return to this view.
		expect(worldPixels(camera.zoom)).toBeGreaterThanOrEqual(size.width * 0.88);
		expect(worldPixels(camera.zoom)).toBeLessThan(size.width);
		expect(camera.zoom).toBeCloseTo(minZoomFor(size), 10);
	});

	it.each([
		['a wide desktop stage', { width: 1037, height: 787 }],
		['a phone', PHONE],
		['a short landscape stage', { width: 844, height: 288 }]
	])('keeps one world across %s', (_name, size) => {
		expect(worldPixels(overviewCamera(size).zoom)).toBeGreaterThanOrEqual(size.width - 1e-6);
		expect(worldPixels(minZoomFor(size))).toBeCloseTo(size.width, 6);
	});

	it('leaves regional framing no farther than one world across', () => {
		const size = { width: 922, height: 607 };
		const everywhere = Array.from({ length: 12 }, (_, index) => place(0, index * 30 - 180));
		const camera = frameCamera(everywhere, size)!;

		expect(worldPixels(camera.zoom)).toBeCloseTo(size.width, 6);
	});

	it.each([
		['a wide desktop stage', { width: 1037, height: 787 }],
		['a smaller desktop stage', { width: 877, height: 607 }],
		['a phone', PHONE]
	])('holds the catalog from Alaska to Antarctica on %s', (_name, size) => {
		const camera = overviewCamera(size);

		for (const latitude of [68, -78.5254]) {
			const { y } = onStage(camera, { latitude, longitude: camera.longitude }, size);
			expect(y).toBeGreaterThan(0);
			expect(y).toBeLessThan(size.height);
		}
	});

	it('keeps to the populated north on a stage too short for all of it', () => {
		expect(overviewCamera({ width: 844, height: 260 }).latitude).toBeCloseTo(22, 5);
	});

	it('is where the map rests with no geographic choice', () => {
		expect(restingCamera(ATLAS_VIEW, DESKTOP)).toEqual(overviewCamera(DESKTOP));
	});
});

describe('frameCamera', () => {
	it('holds a continent clear of the edges', () => {
		const camera = expectAllInside(
			[place(-49.27, -73.04), place(-32.65, -70.01), place(8.8, -73.7)],
			DESKTOP
		);

		expect(camera.longitude).toBeLessThan(-60);
		expect(camera.longitude).toBeGreaterThan(-85);
	});

	it('frames a set across the antimeridian as the small set it is', () => {
		const camera = expectAllInside([place(-16.85, 179.97), place(-17.6, -178.5)], DESKTOP);

		expect(Math.abs(camera.longitude)).toBeGreaterThan(175);
		expect(camera.zoom).toBeGreaterThan(5);
	});

	it('keeps its region around a single mountain, and around two a few kilometres apart', () => {
		for (const places of [[place(45.83, 6.86)], [place(-49.27, -73.04), place(-49.29, -73.1)]]) {
			expect(expectAllInside(places, DESKTOP).zoom).toBe(ATLAS_FRAMING_ZOOM_MAX);
		}
	});

	it('keeps dispersed places within one world', () => {
		const camera = frameCamera(
			[place(63.07, -151), place(-78.5, -85.6), place(27.99, 86.9), place(-43.6, 170.1)],
			PHONE
		)!;

		expect(camera.zoom).toBe(overviewCamera(PHONE).zoom);
	});

	it('keeps a high latitude inside the projection and on the stage', () => {
		const camera = expectAllInside([place(-78.5254, -85.6171), place(-77.5, -84)], DESKTOP);

		expect(camera.latitude).toBeLessThan(-75);
		expect(Math.abs(camera.latitude)).toBeLessThan(85.06);
		expect(frameCamera([place(89.9, 0)], DESKTOP)!.latitude).toBeLessThan(85.06);
	});

	it('answers nothing for no places or none usable', () => {
		expect(frameCamera([], DESKTOP)).toBeUndefined();
		expect(frameCamera([place(Number.NaN, 0), place(95, 0)], DESKTOP)).toBeUndefined();
	});

	it('survives a stage that has no size yet', () => {
		const camera = frameCamera([place(45.8, 6.8), place(46, 7.6)], { width: 0, height: 0 })!;

		expect(Object.values(camera).every(Number.isFinite)).toBe(true);
	});

	it('frames closer on a wider stage', () => {
		const places = [place(45.8, 6.8), place(46.6, 12.7)];

		expect(frameCamera(places, DESKTOP)!.zoom).toBeGreaterThan(frameCamera(places, PHONE)!.zoom);
	});
});
