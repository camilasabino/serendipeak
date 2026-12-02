import { describe, expect, it } from 'vitest';
import { EARTH_RADIUS_KM, greatCircleDistanceKm } from '../nearby/greatCircle';
import {
	clearMeasurement,
	drawingOf,
	finishMeasurement,
	geodesicLine,
	INACTIVE,
	isPicking,
	normalizeCoordinates,
	pathOf,
	placePoint,
	previewOf,
	startMeasurement,
	undoPoint,
	type LngLat,
	type MeasurementState
} from './measurement';

const EIGER = { latitude: 46.5775, longitude: 8.0053 };
const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
const MONT_BLANC = { latitude: 45.8327, longitude: 6.8652 };
const CERVINIA = { latitude: 45.9344, longitude: 7.6313 };

type Extending = Extract<MeasurementState, { phase: 'extending' }>;
type Finished = Extract<MeasurementState, { phase: 'finished' }>;

function trace(...places: (typeof EIGER)[]): MeasurementState {
	return places.reduce(placePoint, startMeasurement(INACTIVE));
}

/** A measurement of two places, still taking more. */
function complete(first = EIGER, second = MATTERHORN): Extending {
	const state = trace(first, second);
	if (state.phase !== 'extending') throw new Error('expected an extending measurement');

	return state;
}

function finished(...places: (typeof EIGER)[]): Finished {
	const state = finishMeasurement(trace(...places));
	if (state.phase !== 'finished') throw new Error('expected a finished measurement');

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
	it('walks inactive, first, extending, finished', () => {
		const first = startMeasurement(INACTIVE);
		const one = placePoint(first, EIGER);
		const two = placePoint(one, MATTERHORN);
		const done = finishMeasurement(two);

		expect(first).toEqual({ phase: 'first' });
		expect(one).toMatchObject({ phase: 'extending', path: { points: [EIGER], legsKm: [] } });
		expect(two).toMatchObject({ phase: 'extending', path: { points: [EIGER, MATTERHORN] } });
		expect(done).toMatchObject({ phase: 'finished', path: { points: [EIGER, MATTERHORN] } });
		expect(isPicking(first)).toBe(true);
		expect(isPicking(one)).toBe(true);
		expect(isPicking(two)).toBe(true);
		expect(isPicking(done)).toBe(false);
		expect(isPicking(INACTIVE)).toBe(false);
	});

	it('does not finish by itself after two places: another place extends the path', () => {
		const two = complete();
		const three = placePoint(two, MONT_BLANC);

		expect(two.phase).toBe('extending');
		expect(three).toMatchObject({ phase: 'extending' });
		expect(pathOf(three)!.points).toEqual([EIGER, MATTERHORN, MONT_BLANC]);
	});

	it('measures two places as the great-circle distance between them, whatever the units', () => {
		expect(complete().path.distanceKm).toBe(greatCircleDistanceKm(EIGER, MATTERHORN));
		expect(complete().path.legsKm).toEqual([greatCircleDistanceKm(EIGER, MATTERHORN)]);
	});

	it('never lets a further place overwrite a finished result', () => {
		const done = finished(EIGER, MATTERHORN);

		expect(placePoint(done, { latitude: 0, longitude: 0 })).toBe(done);
	});

	it('takes no place while not measuring', () => {
		expect(placePoint(INACTIVE, EIGER)).toBe(INACTIVE);
	});

	it('ignores a position it cannot measure, keeping the state it had', () => {
		const first = startMeasurement(INACTIVE);
		const one = placePoint(first, EIGER);
		const two = placePoint(one, MATTERHORN);

		expect(placePoint(first, { latitude: Number.NaN, longitude: 3 })).toBe(first);
		expect(placePoint(one, { latitude: 95, longitude: 3 })).toBe(one);
		expect(placePoint(two, { latitude: 0, longitude: Number.POSITIVE_INFINITY })).toBe(two);
	});

	it('keeps the state as it is when nothing would change', () => {
		const first = startMeasurement(INACTIVE);
		const one = trace(EIGER);

		expect(startMeasurement(first)).toBe(first);
		expect(clearMeasurement(INACTIVE)).toBe(INACTIVE);
		expect(clearMeasurement(first)).toBe(first);
		expect(undoPoint(INACTIVE)).toBe(INACTIVE);
		expect(undoPoint(first)).toBe(first);
		expect(finishMeasurement(INACTIVE)).toBe(INACTIVE);
		expect(finishMeasurement(first)).toBe(first);
		expect(finishMeasurement(one)).toBe(one);
	});

	it('stores the geographic positions, with longitudes wrapped', () => {
		const done = complete({ latitude: 10, longitude: 190 }, { latitude: 10, longitude: -190 });

		expect(done.path.points[0]!.longitude).toBeCloseTo(-170, 9);
		expect(done.path.points[1]!.longitude).toBeCloseTo(170, 9);
	});
});

describe('the total along several places', () => {
	const places = [EIGER, MATTERHORN, MONT_BLANC, CERVINIA];

	it('is the sum of the legs, each measured on its own', () => {
		const legs = [
			greatCircleDistanceKm(EIGER, MATTERHORN),
			greatCircleDistanceKm(MATTERHORN, MONT_BLANC),
			greatCircleDistanceKm(MONT_BLANC, CERVINIA)
		];
		const path = pathOf(trace(...places))!;

		expect(path.legsKm).toEqual(legs);
		expect(path.distanceKm).toBe(legs[0]! + legs[1]! + legs[2]!);
	});

	it('is not the straight line from the first place to the last', () => {
		const path = pathOf(trace(...places))!;

		expect(path.distanceKm).toBeGreaterThan(greatCircleDistanceKm(EIGER, CERVINIA));
	});

	it('is the same as adding the places one at a time, to the last digit', () => {
		let total = 0;
		for (let index = 1; index < places.length; index += 1) {
			total += greatCircleDistanceKm(places[index - 1]!, places[index]!);
		}

		expect(pathOf(trace(...places))!.distanceKm).toBe(total);
	});

	it('counts one leg fewer than places, and none for the first', () => {
		expect(pathOf(trace(EIGER))!.legsKm).toHaveLength(0);
		expect(pathOf(trace(EIGER))!.distanceKm).toBe(0);
		expect(pathOf(trace(...places))!.legsKm).toHaveLength(3);
	});

	it('keeps counting through a path that doubles back on itself', () => {
		const out = greatCircleDistanceKm(EIGER, MATTERHORN);
		const path = pathOf(trace(EIGER, MATTERHORN, EIGER))!;

		expect(path.distanceKm).toBeCloseTo(2 * out, 9);
	});

	it('keeps the finished total as it was while extending', () => {
		expect(finished(...places).path.distanceKm).toBe(pathOf(trace(...places))!.distanceKm);
	});
});

describe('undo', () => {
	const places = [EIGER, MATTERHORN, MONT_BLANC];

	it('removes the last place and its leg, and the total follows', () => {
		const undone = pathOf(undoPoint(trace(...places)))!;
		const two = pathOf(trace(EIGER, MATTERHORN))!;

		expect(undone.points).toEqual([EIGER, MATTERHORN]);
		expect(undone.legsKm).toEqual(two.legsKm);
		expect(undone.distanceKm).toBe(two.distanceKm);
	});

	it('goes back place by place to waiting for the first, still in the mode', () => {
		const one = undoPoint(trace(...places.slice(0, 2)));
		const none = undoPoint(one);

		expect(pathOf(one)!.points).toEqual([EIGER]);
		expect(pathOf(one)!.distanceKm).toBe(0);
		expect(none).toEqual({ phase: 'first' });
		expect(isPicking(none)).toBe(true);
	});

	it('is undone by adding the place again', () => {
		const state = trace(...places);

		expect(pathOf(placePoint(undoPoint(state), MONT_BLANC))).toEqual(pathOf(state));
	});

	it('leaves a finished measurement as it is', () => {
		const done = finished(...places);

		expect(undoPoint(done)).toBe(done);
	});
});

describe('finish', () => {
	it('keeps the places and the total, and stops taking places', () => {
		const extending = trace(EIGER, MATTERHORN, MONT_BLANC);
		const done = finishMeasurement(extending);

		expect(done).toEqual({ phase: 'finished', path: pathOf(extending) });
		expect(isPicking(done)).toBe(false);
	});

	it('needs a leg to keep: one place alone cannot be finished', () => {
		const one = trace(EIGER);

		expect(finishMeasurement(one)).toBe(one);
	});

	it('finishes once, and finishing again changes nothing', () => {
		const done = finished(EIGER, MATTERHORN);

		expect(finishMeasurement(done)).toBe(done);
	});
});

describe('clear and a new measurement', () => {
	it('goes back to waiting for the first place without leaving the mode', () => {
		expect(clearMeasurement(complete())).toEqual({ phase: 'first' });
		expect(clearMeasurement(trace(EIGER))).toEqual({ phase: 'first' });
	});

	it('starts a new measurement from a finished one, with nothing of the old path', () => {
		const fresh = clearMeasurement(finished(EIGER, MATTERHORN, MONT_BLANC));
		const next = placePoint(fresh, CERVINIA);

		expect(fresh).toEqual({ phase: 'first' });
		expect(pathOf(next)!.points).toEqual([CERVINIA]);
		expect(pathOf(next)!.legsKm).toEqual([]);
	});
});

describe('coincident and very short legs', () => {
	it('measures zero and draws the places without a line', () => {
		const done = complete(EIGER, { ...EIGER });

		expect(done.path.distanceKm).toBe(0);
		expect(drawingOf(done)).toEqual({
			endpoints: [
				[EIGER.longitude, EIGER.latitude],
				[EIGER.longitude, EIGER.latitude]
			],
			vertices: [],
			last: [EIGER.longitude, EIGER.latitude],
			line: []
		});
	});

	it('draws the same place reached by two longitudes a turn apart without a line', () => {
		const done = complete({ latitude: 20, longitude: 10 }, { latitude: 20, longitude: 370 });

		expect(done.path.distanceKm).toBeLessThan(1e-9);
		expect(drawingOf(done)?.line).toEqual([]);
	});

	it('keeps a repeated place as a leg of no length, leaving the others and the total alone', () => {
		const path = pathOf(trace(EIGER, EIGER, MATTERHORN))!;

		expect(path.legsKm).toEqual([0, greatCircleDistanceKm(EIGER, MATTERHORN)]);
		expect(path.distanceKm).toBe(greatCircleDistanceKm(EIGER, MATTERHORN));
		expect(drawingOf(trace(EIGER, EIGER, MATTERHORN))!.line).toHaveLength(1);
	});

	it('adds up a run of legs a few meters long without losing them', () => {
		const places = Array.from({ length: 50 }, (_, index) => ({
			latitude: 46.5 + index * 0.00005,
			longitude: 8
		}));
		const path = pathOf(trace(...places))!;

		expect(path.legsKm).toHaveLength(49);
		expect(path.distanceKm).toBeCloseTo(greatCircleDistanceKm(places[0]!, places[49]!), 9);
		expect(path.distanceKm).toBeGreaterThan(0.25);
	});
});

describe('drawingOf', () => {
	it('draws nothing before a first place, the first place alone after it', () => {
		expect(drawingOf(INACTIVE)).toBeUndefined();
		expect(drawingOf(startMeasurement(INACTIVE))).toBeUndefined();
		expect(drawingOf(trace(EIGER))).toEqual({
			endpoints: [[EIGER.longitude, EIGER.latitude]],
			vertices: [],
			last: [EIGER.longitude, EIGER.latitude],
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
		expect(drawing.vertices).toEqual([]);
		expect(drawing.line).toHaveLength(1);
		expect(line![0]).toEqual([EIGER.longitude, EIGER.latitude]);
		expect(line![line!.length - 1]).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
	});

	it('draws the first and the last as the ends and the places between them as vertices', () => {
		const drawing = drawingOf(trace(EIGER, MATTERHORN, MONT_BLANC, CERVINIA))!;

		expect(drawing.endpoints).toEqual([
			[EIGER.longitude, EIGER.latitude],
			[CERVINIA.longitude, CERVINIA.latitude]
		]);
		expect(drawing.vertices).toEqual([
			[MATTERHORN.longitude, MATTERHORN.latitude],
			[MONT_BLANC.longitude, MONT_BLANC.latitude]
		]);
		expect(drawing.last).toEqual([CERVINIA.longitude, CERVINIA.latitude]);
	});

	it('draws one line through every place, a geodesic per leg, joined end to start', () => {
		const drawing = drawingOf(trace(EIGER, MATTERHORN, MONT_BLANC))!;

		expect(drawing.line).toHaveLength(2);
		expect(drawing.line[0]![0]).toEqual([EIGER.longitude, EIGER.latitude]);
		expect(drawing.line[0]!.at(-1)).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
		expect(drawing.line[1]![0]).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
		expect(drawing.line[1]!.at(-1)).toEqual([MONT_BLANC.longitude, MONT_BLANC.latitude]);
	});

	it('draws a finished measurement as it drew it while extending', () => {
		const places = [EIGER, MATTERHORN, MONT_BLANC];

		expect(drawingOf(finished(...places))).toEqual(drawingOf(trace(...places)));
	});

	it('moves the last place on when the path grows, and back when it is undone', () => {
		const three = trace(EIGER, MATTERHORN, MONT_BLANC);

		expect(drawingOf(undoPoint(three))!.last).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
		expect(drawingOf(undoPoint(three))!.vertices).toEqual([]);
		expect(drawingOf(undoPoint(undoPoint(three)))!.endpoints).toHaveLength(1);
		expect(drawingOf(undoPoint(undoPoint(undoPoint(three))))).toBeUndefined();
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

		expect(done.path.distanceKm).toBeCloseTo(
			greatCircleDistanceKm({ latitude: 5, longitude: 0 }, { latitude: 5, longitude: 2 }),
			6
		);
		expect(done.path.distanceKm).toBeLessThan(250);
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

	it('draws every leg of a path that crosses it and comes back, each as one line', () => {
		const farWest = { latitude: 5, longitude: 178 };
		const drawing = drawingOf(trace(farWest, east, west, { latitude: 6, longitude: -178 }))!;

		expect(drawing.line).toHaveLength(3);
		for (const leg of drawing.line) {
			const longitudes = leg.map(([longitude]) => longitude);
			for (let index = 1; index < longitudes.length; index += 1) {
				expect(Math.abs(longitudes[index]! - longitudes[index - 1]!)).toBeLessThan(1);
			}
		}
		expect(drawing.line[0]!.at(-1)![0]).toBeCloseTo(181, 9);
		expect(drawing.line[1]!.at(-1)![0]).toBeCloseTo(-181, 9);
		expect(drawing.line[2]!.at(-1)![0]).toBeCloseTo(182, 9);
	});

	it('totals the legs on either side of it by the short way', () => {
		const path = pathOf(trace(west, east, { latitude: 5, longitude: -177 }))!;
		const degree = greatCircleDistanceKm(
			{ latitude: 5, longitude: 0 },
			{ latitude: 5, longitude: 1 }
		);

		expect(path.distanceKm).toBeCloseTo(4 * degree, 1);
	});
});

describe('edges of the sphere', () => {
	it('draws a straight line between antipodes, where the shortest path is not unique', () => {
		const from = { latitude: 0, longitude: 0 };
		const to = { latitude: 0, longitude: 180 };
		const done = complete(from, to);
		const [line] = drawingOf(done)!.line;

		expect(done.path.distanceKm).toBeCloseTo(Math.PI * EARTH_RADIUS_KM, 3);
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

	it('measures a path along the pole by the short way and draws each leg that the map can show', () => {
		const state = trace(
			{ latitude: 89, longitude: 0 },
			{ latitude: 89, longitude: 120 },
			{ latitude: 89, longitude: -120 }
		);
		const path = pathOf(state)!;
		const drawing = drawingOf(state)!;

		expect(path.legsKm).toHaveLength(2);
		expect(Number.isFinite(path.distanceKm)).toBe(true);
		for (const part of drawing.line) {
			for (const [longitude, latitude] of part) {
				expect(Number.isFinite(longitude)).toBe(true);
				expect(Math.abs(latitude)).toBeLessThanOrEqual(85.0511);
			}
		}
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
						expect(Number.isFinite(done.path.distanceKm)).toBe(true);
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
	const awaiting = drawingOf(trace(EIGER));

	it('draws a committed leg’s geodesic from the first place to the cursor', () => {
		const preview = previewOf(awaiting, true, MATTERHORN)!;
		const committed = drawingOf(complete(EIGER, MATTERHORN))!;

		expect(preview.line).toEqual(committed.line);
		expect(preview.end).toEqual([MATTERHORN.longitude, MATTERHORN.latitude]);
	});

	it('starts from the last place chosen, not the first, once there are several', () => {
		const drawing = drawingOf(trace(EIGER, MATTERHORN, MONT_BLANC));
		const preview = previewOf(drawing, true, CERVINIA)!;
		const leg = drawingOf(trace(MONT_BLANC, CERVINIA))!.line;

		expect(preview.line).toEqual(leg);
		expect(preview.line[0]![0]).toEqual([MONT_BLANC.longitude, MONT_BLANC.latitude]);
	});

	it('builds only the one leg, however long the path is', () => {
		const places = Array.from({ length: 40 }, (_, index) => ({
			latitude: 30 + index,
			longitude: -20 + index * 2
		}));
		const preview = previewOf(drawingOf(trace(...places)), true, { latitude: 0, longitude: 0 })!;
		const last = places.at(-1)!;
		const leg = geodesicLine(
			{ ...last },
			{ latitude: 0, longitude: 0 },
			greatCircleDistanceKm(last, { latitude: 0, longitude: 0 })
		);

		expect(preview.line).toEqual(leg);
	});

	it('exists only while a place is awaited after the first and picking is on', () => {
		expect(previewOf(undefined, true, MATTERHORN)).toBeUndefined();
		expect(previewOf(drawingOf(startMeasurement(INACTIVE)), true, MATTERHORN)).toBeUndefined();
		expect(previewOf(drawingOf(trace(EIGER, MATTERHORN)), true, MONT_BLANC)).toBeDefined();
		expect(previewOf(awaiting, false, MATTERHORN)).toBeUndefined();
	});

	it('has nothing to draw without a position it can measure', () => {
		expect(previewOf(awaiting, true, undefined)).toBeUndefined();
		expect(previewOf(awaiting, true, { latitude: Number.NaN, longitude: 0 })).toBeUndefined();
		expect(previewOf(awaiting, true, { latitude: 95, longitude: 0 })).toBeUndefined();
	});

	it('draws no line, only the end, over the last place', () => {
		const preview = previewOf(awaiting, true, { ...EIGER })!;

		expect(preview.line).toEqual([]);
		expect(preview.end).toEqual([EIGER.longitude, EIGER.latitude]);
	});

	it('follows a cursor across the antimeridian as a committed leg does', () => {
		const west = { latitude: 5, longitude: 179 };
		const drawing = drawingOf(trace(west));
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
