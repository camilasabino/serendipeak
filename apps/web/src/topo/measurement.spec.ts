import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_KM, greatCircleDistanceKm } from '../nearby/greatCircle';
import {
	clearMeasurement,
	drawingOf,
	geodesicLine,
	INACTIVE,
	isPicking,
	normalizeCoordinates,
	placePoint,
	previewOf,
	startMeasurement,
	type LngLat,
	type MeasurementState
} from './measurement';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };

function complete(
	first = EIGER,
	second = MATTERHORN
): Extract<MeasurementState, { phase: 'complete' }> {
	const state = placePoint(placePoint(startMeasurement(INACTIVE), first), second);
	if (state.phase !== 'complete') throw new Error('expected a complete measurement');

	return state;
}

function arcDegrees(a: LngLat, b: LngLat): number {
	return (
		greatCircleDistanceKm(
			{ latitude: a[1], longitude: a[0] },
			{ latitude: b[1], longitude: b[0] }
		) /
		EARTH_RADIUS_KM /
		(Math.PI / 180)
	);
}

describe('normalizeCoordinates', () => {
	it.each([
		[190, -170],
		[180, -180],
		[-180, -180],
		[540, -180],
		[-190, 170],
		[8.0053, 8.0053]
	])('wraps a longitude of %f to %f', (longitude, expected) => {
		expect(normalizeCoordinates({ latitude: 10, longitude })?.longitude).toBeCloseTo(expected, 9);
	});

	it.each([
		['not a number', { latitude: Number.NaN, longitude: 0 }],
		['infinite', { latitude: 0, longitude: Number.POSITIVE_INFINITY }],
		['past the north pole', { latitude: 90.5, longitude: 0 }],
		['past the south pole', { latitude: -91, longitude: 0 }]
	])('rejects a position that is %s', (_name, place) => {
		expect(normalizeCoordinates(place)).toBeUndefined();
	});

	it('keeps the poles themselves', () => {
		expect(normalizeCoordinates({ latitude: 90, longitude: 0 })).toEqual({
			latitude: 90,
			longitude: 0
		});
	});
});

describe('measurement state', () => {
	it('walks inactive, first, second, complete, one place at a time', () => {
		const first = startMeasurement(INACTIVE);
		const second = placePoint(first, EIGER);
		const done = placePoint(second, MATTERHORN);

		expect(first).toEqual({ phase: 'first' });
		expect(second).toEqual({ phase: 'second', first: EIGER });
		expect(done).toMatchObject({ phase: 'complete', first: EIGER, second: MATTERHORN });
		expect(isPicking(first)).toBe(true);
		expect(isPicking(second)).toBe(true);
		expect(isPicking(done)).toBe(false);
		expect(isPicking(INACTIVE)).toBe(false);
	});

	it('measures the great-circle distance between the places as chosen, whatever the units', () => {
		expect(complete().distanceKm).toBe(greatCircleDistanceKm(EIGER, MATTERHORN));
	});

	it('never lets a further place overwrite the result', () => {
		const done = complete();

		expect(placePoint(done, { latitude: 0, longitude: 0 })).toBe(done);
	});

	it('takes no place while not measuring', () => {
		expect(placePoint(INACTIVE, EIGER)).toBe(INACTIVE);
	});

	it('ignores a position it cannot measure, keeping the state it had', () => {
		const first = startMeasurement(INACTIVE);
		const second = placePoint(first, EIGER);

		expect(placePoint(first, { latitude: Number.NaN, longitude: 3 })).toBe(first);
		expect(placePoint(second, { latitude: 95, longitude: 3 })).toBe(second);
	});

	it('keeps the state as it is when nothing would change', () => {
		const first = startMeasurement(INACTIVE);

		expect(startMeasurement(first)).toBe(first);
		expect(clearMeasurement(INACTIVE)).toBe(INACTIVE);
		expect(clearMeasurement(first)).toBe(first);
	});

	it('clears back to the first place without leaving the mode', () => {
		expect(clearMeasurement(complete())).toEqual({ phase: 'first' });
		expect(clearMeasurement(placePoint(startMeasurement(INACTIVE), EIGER))).toEqual({
			phase: 'first'
		});
	});

	it('stores the geographic positions, with longitudes wrapped', () => {
		const done = complete({ latitude: 10, longitude: 190 }, { latitude: 10, longitude: -190 });

		expect(done.first.longitude).toBeCloseTo(-170, 9);
		expect(done.second.longitude).toBeCloseTo(170, 9);
	});
});

describe('coincident points', () => {
	it('measures zero and draws the places without a line', () => {
		const done = complete(EIGER, { ...EIGER });

		expect(done.distanceKm).toBe(0);
		expect(drawingOf(done)).toEqual({
			endpoints: [
				[EIGER.longitude, EIGER.latitude],
				[EIGER.longitude, EIGER.latitude]
			],
			line: []
		});
	});

	it('draws the same place reached by two longitudes a turn apart without a line', () => {
		const done = complete({ latitude: 20, longitude: 10 }, { latitude: 20, longitude: 370 });

		expect(done.distanceKm).toBeLessThan(1e-9);
		expect(drawingOf(done)?.line).toEqual([]);
	});
});

describe('drawingOf', () => {
	it('draws nothing before a first place, the first place alone after it', () => {
		expect(drawingOf(INACTIVE)).toBeUndefined();
		expect(drawingOf(startMeasurement(INACTIVE))).toBeUndefined();
		expect(drawingOf(placePoint(startMeasurement(INACTIVE), EIGER))).toEqual({
			endpoints: [[EIGER.longitude, EIGER.latitude]],
			line: []
		});
	});

	it('draws both places and one line from the first to the second', () => {
		const drawing = drawingOf(complete())!;
		const [line] = drawing.line;

		expect(drawing.endpoints).toEqual([
			[EIGER.longitude, EIGER.latitude],
			[MATTERHORN.longitude, MATTERHORN.latitude]
		]);
		expect(drawing.line).toHaveLength(1);
		expect(line![0]).toEqual([EIGER.longitude, EIGER.latitude]);
		expect(line![line!.length - 1]).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
	});
});

describe('the line follows the distance it states', () => {
	it('bends with the sphere: between two places on one parallel it lies poleward of it', () => {
		const from = { latitude: 60, longitude: 0 };
		const to = { latitude: 60, longitude: 90 };
		const [line] = geodesicLine(from, to, greatCircleDistanceKm(from, to));
		const radians = (degrees: number) => (degrees * Math.PI) / 180;
		const middle = line!.reduce((nearest, point) =>
			Math.abs(point[0] - 45) < Math.abs(nearest[0] - 45) ? point : nearest
		);
		// On the great circle through two places of one latitude, tan(latitude) follows
		// tan(60°) * (sin(90° - longitude) + sin(longitude)); a straight line would stay at 60°.
		const expected = Math.atan(
			Math.tan(radians(60)) * (Math.sin(radians(90 - middle[0])) + Math.sin(radians(middle[0])))
		);

		expect(middle[1]).toBeCloseTo((expected * 180) / Math.PI, 6);
		expect(middle[1]).toBeGreaterThan(67);
	});

	it('is as long as the distance, point by point', () => {
		const from = { latitude: -33, longitude: -70 };
		const to = { latitude: 48, longitude: 11 };
		const distanceKm = greatCircleDistanceKm(from, to);
		const [line] = geodesicLine(from, to, distanceKm);
		let walkedKm = 0;
		for (let index = 1; index < line!.length; index += 1) {
			const [a, b] = [line![index - 1]!, line![index]!];
			walkedKm += greatCircleDistanceKm(
				{ latitude: a[1], longitude: a[0] },
				{ latitude: b[1], longitude: b[0] }
			);
		}

		expect(walkedKm).toBeCloseTo(distanceKm, 3);
	});

	it('samples a long arc at most half a degree apart, and a short one with just two points', () => {
		const from = { latitude: 10, longitude: -60 };
		const to = { latitude: 50, longitude: 40 };
		const [long] = geodesicLine(from, to, greatCircleDistanceKm(from, to));
		const near = { latitude: 46.6, longitude: 8.05 };
		const [short] = geodesicLine(EIGER, near, greatCircleDistanceKm(EIGER, near));

		for (let index = 1; index < long!.length; index += 1) {
			expect(arcDegrees(long![index - 1]!, long![index]!)).toBeLessThanOrEqual(0.5001);
		}
		expect(short).toHaveLength(2);
	});
});

describe('the antimeridian', () => {
	const west = { latitude: 5, longitude: 179 };
	const east = { latitude: 5, longitude: -179 };

	it('is as close as it looks on the globe', () => {
		const done = complete(west, east);

		expect(done.distanceKm).toBeCloseTo(
			greatCircleDistanceKm({ latitude: 5, longitude: 0 }, { latitude: 5, longitude: 2 }),
			6
		);
		expect(done.distanceKm).toBeLessThan(250);
	});

	it('draws one line that runs on past 180 instead of back across the world', () => {
		const drawing = drawingOf(complete(west, east))!;
		const [line] = drawing.line;
		const longitudes = line!.map(([longitude]) => longitude);

		expect(drawing.line).toHaveLength(1);
		expect(longitudes[0]).toBeCloseTo(179, 9);
		expect(longitudes[longitudes.length - 1]).toBeCloseTo(181, 9);
		for (let index = 1; index < longitudes.length; index += 1) {
			expect(Math.abs(longitudes[index]! - longitudes[index - 1]!)).toBeLessThan(1);
		}
	});

	it('runs the other way when the second place lies west of the first', () => {
		const [line] = drawingOf(complete(east, west))!.line;
		const last = line![line!.length - 1]!;

		expect(line![0]![0]).toBeCloseTo(-179, 9);
		expect(last[0]).toBeCloseTo(-181, 9);
	});

	it('keeps the places themselves where they were chosen', () => {
		expect(drawingOf(complete(west, east))!.endpoints).toEqual([
			[179, 5],
			[-179, 5]
		]);
	});
});

describe('edges of the sphere', () => {
	it('draws a straight line between antipodes, where the shortest path is not unique', () => {
		const from = { latitude: 0, longitude: 0 };
		const to = { latitude: 0, longitude: 180 };
		const done = complete(from, to);
		const [line] = drawingOf(done)!.line;

		expect(done.distanceKm).toBeCloseTo(Math.PI * EARTH_RADIUS_KM, 3);
		expect(line!.length).toBeGreaterThanOrEqual(2);
		for (const [longitude, latitude] of line!) {
			expect(Number.isFinite(longitude)).toBe(true);
			expect(Number.isFinite(latitude)).toBe(true);
		}
	});

	it('cuts an arc where it leaves the latitudes the map shows, rather than clamping it to the edge', () => {
		const drawing = drawingOf(
			complete({ latitude: 84, longitude: 0 }, { latitude: 84, longitude: 180 })
		)!;

		expect(drawing.line).toHaveLength(2);
		for (const part of drawing.line) {
			expect(part.length).toBeGreaterThanOrEqual(2);
			for (const [, latitude] of part) {
				expect(Math.abs(latitude)).toBeLessThanOrEqual(85.0511);
			}
		}
		expect(drawing.line[0]![0]).toEqual([0, 84]);
	});

	it('is always finite for any pair of places', () => {
		const places = [-90, -45.5, 0, 33.3, 90];
		const longitudes = [-180, -90.1, 0, 123.4, 179.999];

		for (const a of places) {
			for (const b of places) {
				for (const lonA of longitudes) {
					for (const lonB of longitudes) {
						const done = complete(
							{ latitude: a, longitude: lonA },
							{ latitude: b, longitude: lonB }
						);
						expect(Number.isFinite(done.distanceKm)).toBe(true);
						for (const part of drawingOf(done)!.line) {
							for (const [longitude, latitude] of part) {
								expect(Number.isFinite(longitude) && Number.isFinite(latitude)).toBe(true);
							}
						}
					}
				}
			}
		}
	});
});

describe('previewOf', () => {
	const awaiting = drawingOf(placePoint(startMeasurement(INACTIVE), EIGER));

	it('draws the finished line’s geodesic from the first place to the cursor', () => {
		const preview = previewOf(awaiting, true, MATTERHORN)!;
		const finished = drawingOf(complete(EIGER, MATTERHORN))!;

		expect(preview.line).toEqual(finished.line);
		expect(preview.end).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
	});

	it('exists only while the second place is awaited and picking is on', () => {
		const done = drawingOf(complete())!;

		expect(previewOf(undefined, true, MATTERHORN)).toBeUndefined();
		expect(previewOf(drawingOf(startMeasurement(INACTIVE)), true, MATTERHORN)).toBeUndefined();
		expect(previewOf(done, true, MATTERHORN)).toBeUndefined();
		expect(previewOf(awaiting, false, MATTERHORN)).toBeUndefined();
	});

	it('has nothing to draw without a position it can measure', () => {
		expect(previewOf(awaiting, true, undefined)).toBeUndefined();
		expect(previewOf(awaiting, true, { latitude: Number.NaN, longitude: 0 })).toBeUndefined();
		expect(previewOf(awaiting, true, { latitude: 95, longitude: 0 })).toBeUndefined();
	});

	it('draws no line, only the end, over the first place', () => {
		const preview = previewOf(awaiting, true, { ...EIGER })!;

		expect(preview.line).toEqual([]);
		expect(preview.end).toEqual([EIGER.longitude, EIGER.latitude]);
	});

	it('follows a cursor across the antimeridian as the finished line does', () => {
		const west = { latitude: 5, longitude: 179 };
		const drawing = drawingOf(placePoint(startMeasurement(INACTIVE), west));
		// A map showing the world beside itself reports the cursor at 181°, not -179°.
		const preview = previewOf(drawing, true, { latitude: 5, longitude: 181 })!;
		const [line] = preview.line;
		const longitudes = line!.map(([longitude]) => longitude);

		expect(preview.line).toHaveLength(1);
		expect(preview.end[0]).toBeCloseTo(-179, 9);
		expect(longitudes[0]).toBeCloseTo(179, 9);
		expect(longitudes[longitudes.length - 1]).toBeCloseTo(181, 9);
		expect(preview.line).toEqual(drawingOf(complete(west, { latitude: 5, longitude: -179 }))!.line);
	});
});
