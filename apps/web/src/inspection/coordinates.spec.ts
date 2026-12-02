import { describe, expect, it } from 'vitest';
import { normalizeCoordinates } from './coordinates';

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
