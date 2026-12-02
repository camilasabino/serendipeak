import type { AtlasMarker } from '../../stage/globe/atlasMarkers';
import type { MapViewport } from '../../topo/summitView';
import {
	ATLAS_MAP_ZOOM_MAX,
	frameCamera,
	mercator,
	worldPixels,
	wrapLongitude,
	type AtlasCamera
} from './atlasMapFraming';

export const ATLAS_CLUSTERING = {
	/** Markers closer than this on screen are drawn as one, counted. */
	radiusPixels: 34,
	/** From this zoom every mountain is drawn on its own; what still overlaps asks which one. */
	maxZoom: 9,
	/** Clusters are worked out again only when the zoom crosses one of these steps. */
	zoomStep: 0.25,
	/** The least a press on a cluster zooms in. */
	minExpansion: 1.5
} as const;

/** One mountain, or several too close to tell apart at the zoom, and where its mark stands. */
export interface AtlasCluster {
	key: string;
	members: readonly AtlasMarker[];
	latitude: number;
	longitude: number;
}

export function clusteringZoom(zoom: number): number {
	return Math.floor(zoom / ATLAS_CLUSTERING.zoomStep) * ATLAS_CLUSTERING.zoomStep;
}

// The higher summit seeds a cluster, then the slug: the same catalog always clusters the same way.
function bySeedOrder(a: AtlasMarker, b: AtlasMarker): number {
	const higher = b.elevationMeters - a.elevationMeters;
	if (higher !== 0) {
		return higher;
	}

	return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

function clusterOf(members: AtlasMarker[]): AtlasCluster {
	const seed = members[0]!;
	if (members.length === 1) {
		return { key: seed.slug, members, latitude: seed.latitude, longitude: seed.longitude };
	}
	let latitude = 0;
	let longitude = 0;
	for (const member of members) {
		latitude += member.latitude;
		// Averaged around the seed, so a pair across the antimeridian meets there, not at Greenwich.
		longitude += seed.longitude + wrapLongitude(member.longitude - seed.longitude);
	}

	return {
		key: members.map(({ slug }) => slug).join(' '),
		members,
		latitude: latitude / members.length,
		longitude: wrapLongitude(longitude / members.length)
	};
}

/**
 * Groups markers by how close they stand on screen at a zoom, wherever the map is panned: each
 * unclaimed marker, highest first, takes the unclaimed ones within reach of it. O(n²) over a
 * catalog of under a hundred mountains.
 */
export function clusterMarkers(markers: readonly AtlasMarker[], zoom: number): AtlasCluster[] {
	const ordered = [...markers].sort(bySeedOrder);
	if (zoom >= ATLAS_CLUSTERING.maxZoom) {
		return ordered.map((marker) => clusterOf([marker]));
	}

	const reach = ATLAS_CLUSTERING.radiusPixels / worldPixels(zoom);
	const points = ordered.map(mercator);
	const claimed = new Set<number>();
	const clusters: AtlasCluster[] = [];
	for (const [seed, marker] of ordered.entries()) {
		if (claimed.has(seed)) {
			continue;
		}
		const members = [marker];
		for (let other = seed + 1; other < ordered.length; other += 1) {
			const across = Math.abs(points[other]!.x - points[seed]!.x);
			const down = points[other]!.y - points[seed]!.y;
			if (!claimed.has(other) && Math.hypot(Math.min(across, 1 - across), down) <= reach) {
				claimed.add(other);
				members.push(ordered[other]!);
			}
		}
		clusters.push(clusterOf(members));
	}

	return clusters;
}

/**
 * Where a press on a cluster takes the map: close enough to hold its mountains and spread them,
 * always closer than it was. Mountains no zoom of the cluster can separate end up past
 * `maxZoom`, each drawn on its own.
 */
export function expansionCamera(
	members: readonly AtlasMarker[],
	zoom: number,
	size: MapViewport
): AtlasCamera | undefined {
	const framed = frameCamera(members, size, ATLAS_CLUSTERING.maxZoom);
	if (!framed) {
		return undefined;
	}
	const closer = Math.max(framed.zoom, zoom + ATLAS_CLUSTERING.minExpansion);

	return { ...framed, zoom: Math.min(ATLAS_MAP_ZOOM_MAX, closer) };
}
