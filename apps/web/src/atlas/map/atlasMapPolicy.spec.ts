import { describe, expect, it } from 'vitest';
import { ATLAS_VIEW } from '../../stage/globe/atlasView';
import { reframes, type AtlasFraming } from './atlasMapPolicy';

const framing = (scope: string, ...longitudes: number[]): AtlasFraming => ({
	scope,
	view: longitudes.length
		? { ...ATLAS_VIEW, focus: longitudes.map((longitude) => ({ latitude: 0, longitude })) }
		: ATLAS_VIEW
});

describe('reframes', () => {
	const chile = framing('CL', -70, -73);
	const chileHigh = framing('CL', -70);
	const nepal = framing('NP', 86);

	it.each([true, false])('never moves for the same places (framed: %s)', (framed) => {
		expect(reframes({ framing: chile, framed }, framing('CL', -70, -73))).toBe(false);
		expect(reframes({ framing: chile, framed }, framing('AR', -70, -73))).toBe(false);
	});

	it('follows a new geographic choice, even on a map the reader moved', () => {
		expect(reframes({ framing: chile, framed: false }, nepal)).toBe(true);
		expect(reframes({ framing: chile, framed: false }, framing('all'))).toBe(true);
	});

	it('keeps a map the reader moved when only the places inside the choice narrow', () => {
		expect(reframes({ framing: chile, framed: false }, chileHigh)).toBe(false);
	});

	it('follows them on an untouched map, as the globe does', () => {
		expect(reframes({ framing: chile, framed: true }, chileHigh)).toBe(true);
	});
});
