import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { summitZoom, type MapViewport } from './summitView';

/** How many zoom levels the surroundings may sit below the zoom the map opens on the summit with. */
export const SURROUNDINGS_MAX_ZOOM_OUT = 4;

/**
 * The lowest zoom the surroundings may take. The hiking style shades the relief at every zoom and
 * names the major peaks from zoom 7, but draws its contours only from 11, so a frame this wide is
 * regional context rather than terrain: the limit keeps it to summits that share a mountain range
 * or valley system. Measured on the catalog, 9 left the Eiger and Matterhorn (72 km apart) without
 * a frame on any screen, and 8.5 frames them on a desktop-sized map while a continental pair such
 * as Mount Kenya and Kilimanjaro (325 km) stays out at every size.
 */
export const SURROUNDINGS_ZOOM_FLOOR = 8.5;

// Web Mercator ends here; a summit beyond it has no place on the map.
const MERCATOR_MAX_LATITUDE = 85.0511;

export interface GeoBounds {
	west: number;
	south: number;
	east: number;
	north: number;
}

/** Pixels kept clear inside each edge of the map. */
export interface EdgePadding {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export interface CameraFit {
	/** Longitude, latitude. The longitude may lie past ±180 when the frame crosses the antimeridian. */
	center: [number, number];
	zoom: number;
}

/**
 * The camera that frames `bounds` inside `padding` at the map's size, or undefined when it cannot.
 * The renderer owns the projection, so the frame is fitted by it; this module only decides what to ask.
 */
export type FitBounds = (bounds: GeoBounds, padding: EdgePadding) => CameraFit | undefined;

export type SurroundingsNeighbour = Pick<NearbyMountain, 'slug' | 'coordinates' | 'distanceKm'>;

export interface SurroundingsFraming extends CameraFit {
	/** The neighbours the frame holds along with the summit, nearest first. */
	included: readonly string[];
}

interface Place {
	latitude: number;
	longitude: number;
}

/**
 * `longitude` as the equivalent value within half a turn of `reference`, so places either side of
 * the antimeridian lie next to each other instead of a world apart.
 */
export function unwrapLongitude(longitude: number, reference: number): number {
	const turn = (((longitude - reference + 180) % 360) + 360) % 360;

	return reference + turn - 180;
}

/**
 * The room kept inside the map's edges, so the summits framed stand clear of the controls in its
 * corners and columns: more above the summit, where its label rides, and below, over the provider's
 * credit and the scale and legend stack. On a small map it never takes more than 30% of a side.
 */
export function surroundingsPadding({ width, height }: MapViewport): EdgePadding {
	const horizontal = inset(width, 0.14, 64, 144);

	return {
		top: inset(height, 0.16, 64, 120),
		right: horizontal,
		bottom: inset(height, 0.16, 72, 120),
		left: horizontal
	};
}

function inset(side: number, share: number, min: number, max: number): number {
	return Math.round(Math.min(Math.max(side * share, min), max, side * 0.3));
}

function mappable({ latitude, longitude }: Place): boolean {
	return (
		Number.isFinite(latitude) &&
		Number.isFinite(longitude) &&
		Math.abs(latitude) <= MERCATOR_MAX_LATITUDE
	);
}

function byDistanceThenSlug(a: SurroundingsNeighbour, b: SurroundingsNeighbour): number {
	if (a.distanceKm !== b.distanceKm) {
		return a.distanceKm - b.distanceKm;
	}

	return a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0;
}

function extend(bounds: GeoBounds, { latitude, longitude }: Place): GeoBounds {
	return {
		west: Math.min(bounds.west, longitude),
		south: Math.min(bounds.south, latitude),
		east: Math.max(bounds.east, longitude),
		north: Math.max(bounds.north, latitude)
	};
}

/**
 * The frame that shows the summit together with its nearest neighbours, as many as keep it useful
 * for placing the summit in its geography. Neighbours are taken nearest first and each is added to
 * the bounds only while the camera that fits them stays within the limits; the first that would
 * not fit stops the walk, so the frame never skips a closer summit for a farther one. The camera
 * never opens closer than the summit's own view, which two close summits would otherwise pull in
 * to, and never lower than `SURROUNDINGS_MAX_ZOOM_OUT` levels below it or `SURROUNDINGS_ZOOM_FLOOR`.
 * It is undefined when no neighbour fits.
 *
 * It reads only the summit, the neighbours and the map's size, never where the map happens to be,
 * so one mountain at one size always frames the same. Longitudes are taken as near the summit as
 * the antimeridian allows, and a place beyond Mercator's latitude is left out. The cost is one fit
 * per neighbour considered, at most the list's length.
 */
export function selectSurroundings(
	summit: Place,
	neighbours: readonly SurroundingsNeighbour[],
	viewport: MapViewport,
	fit: FitBounds
): SurroundingsFraming | undefined {
	if (!mappable(summit) || viewport.width <= 0 || viewport.height <= 0) {
		return undefined;
	}

	const opening = summitZoom(summit.latitude, viewport);
	const floor = Math.max(SURROUNDINGS_ZOOM_FLOOR, opening - SURROUNDINGS_MAX_ZOOM_OUT);
	const padding = surroundingsPadding(viewport);
	let bounds: GeoBounds = {
		west: summit.longitude,
		south: summit.latitude,
		east: summit.longitude,
		north: summit.latitude
	};
	let framing: SurroundingsFraming | undefined;

	for (const neighbour of [...neighbours].sort(byDistanceThenSlug)) {
		const place = {
			latitude: neighbour.coordinates.latitude,
			longitude: unwrapLongitude(neighbour.coordinates.longitude, summit.longitude)
		};
		if (!mappable(place)) {
			continue;
		}

		const candidate = extend(bounds, place);
		const camera = fit(candidate, padding);
		if (!camera || !Number.isFinite(camera.zoom) || camera.zoom < floor) {
			break;
		}

		bounds = candidate;
		framing = {
			center: camera.center,
			zoom: Math.min(camera.zoom, opening),
			included: [...(framing?.included ?? []), neighbour.slug]
		};
	}

	return framing;
}
