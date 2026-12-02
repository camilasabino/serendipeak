import { describe, expect, it } from 'vitest';
import type { AtlasMarker } from '../../stage/globe/atlasMarkers';
import { ATLAS_CLUSTERING, clusteringZoom, clusterMarkers, expansionCamera } from './atlasClusters';

const marker = (
	slug: string,
	latitude: number,
	longitude: number,
	elevationMeters = 1000
): AtlasMarker => ({ slug, name: slug, latitude, longitude, elevationMeters });

const FITZ_ROY = marker('fitz-roy', -49.2713, -73.0432, 3405);
const CERRO_TORRE = marker('cerro-torre', -49.2906, -73.099, 3133);
const ACONCAGUA = marker('aconcagua', -32.6532, -70.0109, 6961);
const OLYMPUS = marker('olympus', 40.08, 22.35, 2917);
const SIZE = { width: 860, height: 640 };

const members = (zoom: number, markers: AtlasMarker[]) =>
	clusterMarkers(markers, zoom).map((cluster) => cluster.members.map(({ slug }) => slug));

describe('clusterMarkers', () => {
	const catalog = [FITZ_ROY, OLYMPUS, CERRO_TORRE, ACONCAGUA];

	it('counts together what stands too close to tell apart at world scale', () => {
		expect(members(1, catalog)).toEqual([['aconcagua'], ['fitz-roy', 'cerro-torre'], ['olympus']]);
	});

	it('draws each mountain on its own once the zoom separates them or reaches its limit', () => {
		expect(members(ATLAS_CLUSTERING.maxZoom, catalog)).toHaveLength(4);
		const coincident = [marker('a', 10, 10), marker('b', 10, 10)];
		expect(members(ATLAS_CLUSTERING.maxZoom - 0.25, coincident)).toHaveLength(1);
		expect(members(ATLAS_CLUSTERING.maxZoom, coincident)).toHaveLength(2);
	});

	it('never loses or repeats a mountain', () => {
		for (const zoom of [-1, 0.3, 2, 5, 8, 12]) {
			expect(members(zoom, catalog).flat().sort()).toEqual([
				'aconcagua',
				'cerro-torre',
				'fitz-roy',
				'olympus'
			]);
		}
	});

	it('gives the same clusters whatever order the catalog arrives in', () => {
		expect(clusterMarkers([...catalog].reverse(), 2)).toEqual(clusterMarkers(catalog, 2));
	});

	it('joins neighbours across the antimeridian and stands between them there', () => {
		const [cluster, other] = clusterMarkers(
			[marker('east', -17, 179.9), marker('west', -17, -179.9)],
			3
		);

		expect(other).toBeUndefined();
		expect(Math.abs(cluster!.longitude)).toBeCloseTo(180, 5);
	});

	it('draws nothing for no markers', () => {
		expect(clusterMarkers([], 2)).toEqual([]);
	});
});

describe('clusteringZoom', () => {
	it('holds between steps, so a slow zoom does not regroup every frame', () => {
		expect(clusteringZoom(3.01)).toBe(3);
		expect(clusteringZoom(3.24)).toBe(3);
		expect(clusteringZoom(3.25)).toBe(3.25);
		expect(clusteringZoom(-0.1)).toBe(-0.25);
	});
});

describe('expansionCamera', () => {
	it('closes in on the cluster far enough to separate its mountains', () => {
		const camera = expansionCamera([FITZ_ROY, CERRO_TORRE], 1, SIZE)!;

		expect(camera.latitude).toBeCloseTo(-49.28, 0);
		expect(camera.zoom).toBe(ATLAS_CLUSTERING.maxZoom);
		expect(members(camera.zoom, [FITZ_ROY, CERRO_TORRE])).toHaveLength(2);
	});

	it('always zooms in, even when the framing alone would not', () => {
		const camera = expansionCamera([marker('a', 0, 0), marker('b', 30, 60)], 4, SIZE)!;

		expect(camera.zoom).toBeGreaterThanOrEqual(4 + ATLAS_CLUSTERING.minExpansion);
	});
});
