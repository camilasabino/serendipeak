import { describe, expect, it } from 'vitest';
import { SUMMIT_SPAN_METERS, SUMMIT_ZOOM_MAX, SUMMIT_ZOOM_MIN, summitZoom } from './summitView';

const EQUATOR_METERS = 40_075_016.686;

function spanAt(latitude: number, zoom: number, pixels: number): number {
	const metersPerPixel =
		(EQUATOR_METERS * Math.cos((latitude * Math.PI) / 180)) / (512 * 2 ** zoom);
	return metersPerPixel * pixels;
}

describe('summitZoom', () => {
	it('spans the summit distance across the shorter side of the map', () => {
		const zoom = summitZoom(-32.65, { width: 922, height: 687 });

		expect(spanAt(-32.65, zoom, 687)).toBeCloseTo(SUMMIT_SPAN_METERS, 0);
	});

	it('depends only on the shorter side, whatever the orientation', () => {
		expect(summitZoom(45.98, { width: 390, height: 600 })).toBe(
			summitZoom(45.98, { width: 600, height: 390 })
		);
	});

	it('is deterministic for a mountain and a map size', () => {
		const viewport = { width: 1024, height: 768 };

		expect(summitZoom(27.99, viewport)).toBe(summitZoom(27.99, viewport));
	});

	it('is the same north and south of the equator', () => {
		expect(summitZoom(-49.27, { width: 800, height: 500 })).toBe(
			summitZoom(49.27, { width: 800, height: 500 })
		);
	});

	it('never opens below the zoom the contours are drawn from, even near the poles', () => {
		expect(summitZoom(63.07, { width: 922, height: 687 })).toBe(SUMMIT_ZOOM_MIN);
		expect(summitZoom(-78.53, { width: 320, height: 368 })).toBe(SUMMIT_ZOOM_MIN);
	});

	it('survives a container that has no size yet', () => {
		expect(summitZoom(-3.08, { width: 0, height: 0 })).toBe(SUMMIT_ZOOM_MIN);
	});

	it('never opens beyond the closest summit view on a very large map', () => {
		expect(summitZoom(0, { width: 20_000, height: 20_000 })).toBe(SUMMIT_ZOOM_MAX);
	});
});
