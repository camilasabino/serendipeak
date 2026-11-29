import { describe, expect, it } from 'vitest';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { topoSightings } from './topoSightings';

function mountain(slug: string, latitude: number, longitude: number): NearbyMountain {
	return {
		slug,
		name: slug,
		place: 'Somewhere',
		elevationMeters: 4000,
		coordinates: { latitude, longitude },
		distanceKm: 10
	};
}

const VIEWPORT = { width: 800, height: 500 };

describe('topoSightings', () => {
	it('puts each neighbour where the map projects it, even far outside the viewport', () => {
		const readings = topoSightings(
			[mountain('near', 1, 2), mountain('far', 3, 4)],
			(latitude, longitude) => ({ x: longitude * 1000, y: -latitude * 900 }),
			VIEWPORT
		);

		expect(readings.viewport).toEqual(VIEWPORT);
		expect(readings.nearby).toEqual([
			{ slug: 'near', sighting: { kind: 'ahead', x: 2000, y: -900 } },
			{ slug: 'far', sighting: { kind: 'ahead', x: 4000, y: -2700 } }
		]);
	});

	it('keeps the neighbours in the order given, the nearest first', () => {
		const readings = topoSightings(
			[mountain('b', 0, 0), mountain('a', 0, 0)],
			() => ({ x: 0, y: 0 }),
			VIEWPORT
		);

		expect(readings.nearby.map(({ slug }) => slug)).toEqual(['b', 'a']);
	});

	it('marks no neighbour concealed and leaves the presented summit to the map’s own marker', () => {
		const readings = topoSightings([mountain('a', 0, 0)], () => ({ x: 1, y: 1 }), VIEWPORT);

		expect(readings.presented).toEqual({ kind: 'unknown' });
		expect(readings.nearby[0]).not.toHaveProperty('concealed');
	});

	it('reads a place the map cannot project as unknown, never as a position', () => {
		const readings = topoSightings(
			[mountain('gone', 0, 0), mountain('broken', 1, 1)],
			(latitude) => (latitude === 0 ? undefined : { x: Number.NaN, y: 0 }),
			VIEWPORT
		);

		expect(readings.nearby.map(({ sighting }) => sighting)).toEqual([
			{ kind: 'unknown' },
			{ kind: 'unknown' }
		]);
	});
});
