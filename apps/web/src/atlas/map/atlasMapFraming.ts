import type { AtlasView as GeographicView, GeoPoint } from '../../stage/globe/atlasView';
import type { MapViewport } from '../../topo/summitView';

/** Where the atlas map looks. North is always up and the map is never tilted. */
export interface AtlasCamera {
	latitude: number;
	longitude: number;
	zoom: number;
}

export const ATLAS_MAP_ZOOM_MAX = 14;

/** MapLibre's own floor; a very narrow stage needs a negative zoom to hold the whole world. */
const ZOOM_FLOOR = -2;

/**
 * The closest the map frames a selection on its own: one mountain, or a few a short walk apart, keep
 * their region around them. The mountain page is where a summit is looked at closely.
 */
export const ATLAS_FRAMING_ZOOM_MAX = 7;

// Greenwich at the centre puts the seam in the Pacific, and a northern middle latitude holds the bulk
// of the land on a stage too short for all of it.
const OVERVIEW_CENTER = { latitude: 22, longitude: 10 };

// The latitudes an overview shows whole where the stage is tall enough: northern Europe and Alaska
// down to the summits of Antarctica.
const OVERVIEW_BAND = { north: 70, south: -80.5 } as const;

// The outermost summits an overview keeps clear of the view switch above and the credit below.
const OVERVIEW_SUMMITS = { north: 68, south: -78.6 } as const;
const OVERVIEW_MARGIN = { top: 64, bottom: 24 } as const;
// The most of the world's width a wide, short stage may show twice to hold those summits.
const OVERVIEW_REPEAT_MAX = 0.12;

// Room for the view switch above, the control columns at the sides, and the scale, the legend and
// the provider's credit below; never more than this share of a side on a small stage.
const PADDING = { top: 80, right: 72, bottom: 96, left: 72 } as const;
const PADDING_SHARE_MAX = 0.18;

const TILE_PIXELS = 512;
/** Where Web Mercator ends. */
export const MERCATOR_LATITUDE_MAX = 85.051129;

/** Web Mercator coordinates as fractions of the world: x eastwards from -180, y southwards. */
export function mercator({ latitude, longitude }: GeoPoint): { x: number; y: number } {
	const clamped = Math.min(MERCATOR_LATITUDE_MAX, Math.max(-MERCATOR_LATITUDE_MAX, latitude));
	const radians = (clamped * Math.PI) / 180;

	return {
		x: (longitude + 180) / 360,
		y: (1 - Math.log(Math.tan(Math.PI / 4 + radians / 2)) / Math.PI) / 2
	};
}

function latitudeAt(y: number): number {
	return (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
}

// The latitude at `y`, pulled in so a stage reaching `halfHeight` of the world to each side stays on
// the map.
function latitudeWithin(y: number, halfHeight: number): number {
	return latitudeAt(halfHeight >= 0.5 ? 0.5 : Math.min(1 - halfHeight, Math.max(halfHeight, y)));
}

/** The size of the whole world, in pixels, at a zoom. */
export function worldPixels(zoom: number): number {
	return TILE_PIXELS * 2 ** zoom;
}

function zoomForWorld(pixels: number): number {
	return Math.log2(pixels / TILE_PIXELS);
}

export function wrapLongitude(longitude: number): number {
	return ((((longitude + 180) % 360) + 360) % 360) - 180;
}

function oneWorldZoom({ width }: MapViewport): number {
	return Math.max(ZOOM_FLOOR, zoomForWorld(Math.max(1, width)));
}

// MapLibre never leaves ground missing above or below the world, so a tall stage opens closer.
function widestZoom(size: MapViewport): number {
	return Math.max(oneWorldZoom(size), zoomForWorld(Math.max(1, size.height)));
}

// The world's size that holds the outermost summits between the margins, on a wide stage that one
// world across would cut them from and that need repeat only a sliver of it to hold them.
function fittedWorld({ width, height }: MapViewport): number | undefined {
	const span =
		mercator({ latitude: OVERVIEW_SUMMITS.south, longitude: 0 }).y -
		mercator({ latitude: OVERVIEW_SUMMITS.north, longitude: 0 }).y;
	const fitted = (height - OVERVIEW_MARGIN.top - OVERVIEW_MARGIN.bottom) / span;
	const least = Math.max(height, width * (1 - OVERVIEW_REPEAT_MAX));

	return fitted < width && fitted >= least ? fitted : undefined;
}

/**
 * As far out as the reader may go: one copy of the world across the stage, so a mountain is never
 * shown on one copy and missing from the one beside it, except for the sliver of ocean an overview
 * may need repeated to fit a short stage.
 */
export function minZoomFor(size: MapViewport): number {
	const fitted = fittedWorld(size);

	return fitted === undefined ? oneWorldZoom(size) : zoomForWorld(fitted);
}

export function overviewCamera(size: MapViewport): AtlasCamera {
	const fitted = fittedWorld(size);
	if (fitted !== undefined) {
		const north = mercator({ latitude: OVERVIEW_SUMMITS.north, longitude: 0 }).y;
		const y = north + (size.height / 2 - OVERVIEW_MARGIN.top) / fitted;

		return {
			latitude: latitudeWithin(y, size.height / 2 / fitted),
			longitude: OVERVIEW_CENTER.longitude,
			zoom: zoomForWorld(fitted)
		};
	}

	const zoom = widestZoom(size);
	const halfHeight = size.height / 2 / worldPixels(zoom);
	const north = mercator({ latitude: OVERVIEW_BAND.north, longitude: 0 }).y;
	const south = mercator({ latitude: OVERVIEW_BAND.south, longitude: 0 }).y;
	const preferred = mercator(OVERVIEW_CENTER).y;
	// Moved south only as far as the band needs, and only where the whole band then fits.
	const y = 2 * halfHeight >= south - north ? Math.max(preferred, south - halfHeight) : preferred;

	return {
		latitude: latitudeWithin(y, halfHeight),
		longitude: OVERVIEW_CENTER.longitude,
		zoom
	};
}

interface Span {
	start: number;
	width: number;
}

// The narrowest arc of longitude holding every place: the complement of the widest gap between
// neighbouring places going round, which is what makes a set across the antimeridian a small one.
function longitudeSpan(places: readonly GeoPoint[]): Span {
	const sorted = places.map(({ longitude }) => wrapLongitude(longitude)).sort((a, b) => a - b);
	let gap = sorted[0]! + 360 - sorted.at(-1)!;
	let start = sorted[0]!;
	for (let index = 1; index < sorted.length; index += 1) {
		const between = sorted[index]! - sorted[index - 1]!;
		if (between > gap) {
			gap = between;
			start = sorted[index]!;
		}
	}

	return { start, width: 360 - gap };
}

function isUsable({ latitude, longitude }: GeoPoint): boolean {
	return Number.isFinite(latitude) && Number.isFinite(longitude) && Math.abs(latitude) <= 90;
}

function inset(padding: number, side: number): number {
	return Math.min(padding, side * PADDING_SHARE_MAX);
}

/**
 * The camera that holds every place clear of the stage's controls, no closer than `maxZoom` and no
 * farther than one world across the stage. Undefined when no place has usable coordinates. O(n log n).
 */
export function frameCamera(
	places: readonly GeoPoint[],
	size: MapViewport,
	maxZoom: number = ATLAS_FRAMING_ZOOM_MAX
): AtlasCamera | undefined {
	const usable = places.filter(isUsable);
	if (usable.length === 0) {
		return undefined;
	}

	const span = longitudeSpan(usable);
	const ys = usable.map((place) => mercator(place).y);
	const top = Math.min(...ys);
	const bottom = Math.max(...ys);
	const padding = {
		top: inset(PADDING.top, size.height),
		right: inset(PADDING.right, size.width),
		bottom: inset(PADDING.bottom, size.height),
		left: inset(PADDING.left, size.width)
	};
	const room = {
		width: Math.max(1, size.width - padding.left - padding.right),
		height: Math.max(1, size.height - padding.top - padding.bottom)
	};
	// A set with no extent along an axis puts no limit on the zoom along it.
	const fit = Math.min(
		span.width > 0 ? zoomForWorld((room.width * 360) / span.width) : maxZoom,
		bottom > top ? zoomForWorld(room.height / (bottom - top)) : maxZoom
	);
	const zoom = Math.max(widestZoom(size), Math.min(maxZoom, fit));
	const world = worldPixels(zoom);
	// The places are centred in the room left by the padding, not in the whole stage.
	const x =
		mercator({ latitude: 0, longitude: span.start }).x +
		span.width / 720 +
		(padding.right - padding.left) / 2 / world;
	const halfHeight = size.height / 2 / world;
	const y = (top + bottom) / 2 + (padding.bottom - padding.top) / 2 / world;

	return {
		latitude: latitudeWithin(y, halfHeight),
		longitude: wrapLongitude(x * 360 - 180),
		zoom
	};
}

/**
 * Where the map rests for what the reader has narrowed the atlas to: the places the globe would
 * frame, or the whole world when it would show its overview.
 */
export function restingCamera(view: GeographicView, size: MapViewport): AtlasCamera {
	return (view.focus && frameCamera(view.focus, size)) || overviewCamera(size);
}
