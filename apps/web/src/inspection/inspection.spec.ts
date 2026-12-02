import { describe, expect, it } from 'vitest';
import {
	INSPECTION_INACTIVE,
	markerOf,
	selectPlace,
	startInspection,
	type InspectionState
} from './inspection';

const ACONCAGUA = { latitude: -32.65321, longitude: -70.01112 };
const TAVEUNI = { latitude: -16.85, longitude: 179.97 };

const awaiting = startInspection(INSPECTION_INACTIVE);

describe('startInspection', () => {
	it('waits for a place, and changes nothing once inspecting', () => {
		const selected = selectPlace(awaiting, ACONCAGUA);

		expect(awaiting).toEqual({ phase: 'awaiting' });
		expect(startInspection(awaiting)).toBe(awaiting);
		expect(startInspection(selected)).toBe(selected);
	});
});

describe('selectPlace', () => {
	it('keeps the place to the digit it was reported at', () => {
		const place = { latitude: -32.653214567, longitude: -70.011123456 };

		expect(selectPlace(awaiting, place)).toEqual({ phase: 'selected', place });
	});

	it('replaces the place before with the next one', () => {
		const first = selectPlace(awaiting, ACONCAGUA);
		const second = selectPlace(first, TAVEUNI);

		expect(second).toEqual({ phase: 'selected', place: TAVEUNI });
	});

	it.each([
		[190, -170],
		[180, -180],
		[-180, -180],
		[540, -180],
		[-190, 170]
	])('wraps a longitude of %f the way the measurement does, to %f', (longitude, expected) => {
		const state = selectPlace(awaiting, { latitude: 10, longitude });

		expect(state.phase === 'selected' && state.place.longitude).toBeCloseTo(expected, 9);
	});

	it.each([
		['not a number', { latitude: Number.NaN, longitude: 0 }],
		['infinite', { latitude: 0, longitude: Number.NEGATIVE_INFINITY }],
		['past the north pole', { latitude: 90.5, longitude: 0 }],
		['past the south pole', { latitude: -91, longitude: 0 }]
	])('ignores a position that is %s, keeping the place before', (_name, place) => {
		const first = selectPlace(awaiting, ACONCAGUA);

		expect(selectPlace(awaiting, place)).toBe(awaiting);
		expect(selectPlace(first, place)).toBe(first);
	});

	it('takes nothing outside the mode', () => {
		expect(selectPlace(INSPECTION_INACTIVE, ACONCAGUA)).toBe(INSPECTION_INACTIVE);
	});
});

describe('markerOf', () => {
	it('is the selected place in the order the map takes, and nothing before', () => {
		const states: InspectionState[] = [INSPECTION_INACTIVE, awaiting];

		expect(states.map(markerOf)).toEqual([undefined, undefined]);
		expect(markerOf(selectPlace(awaiting, ACONCAGUA))).toEqual([-70.01112, -32.65321]);
	});

	it('marks a place across the antimeridian at its wrapped longitude', () => {
		expect(markerOf(selectPlace(awaiting, { latitude: 1, longitude: 181 }))).toEqual([-179, 1]);
	});
});
