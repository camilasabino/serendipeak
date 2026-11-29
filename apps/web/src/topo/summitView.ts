/** A map viewport in CSS pixels. */
export interface MapViewport {
	width: number;
	height: number;
}

// Web Mercator ground resolution for 512 px tiles, which MapLibre's zoom levels are defined on.
const EQUATOR_METERS = 40_075_016.686;
const TILE_PIXELS = 512;

/**
 * The ground distance the shorter side of the map covers when it opens on a summit: enough for the
 * neighbouring ridges and valleys, close enough for the contours around the summit to stay legible.
 */
export const SUMMIT_SPAN_METERS = 12_000;

/**
 * The provider's hiking style draws contours from zoom 11, and Mercator needs lower zooms for the
 * same ground span the farther a summit lies from the equator (Denali, Vinson), so the map never
 * opens below it. Above 14 the style adds no detail the summit's surroundings need.
 */
export const SUMMIT_ZOOM_MIN = 11;
export const SUMMIT_ZOOM_MAX = 14;

/** How far the reader may zoom the map, wider than the summit view in both directions. */
export const MAP_ZOOM_MIN = 3;
export const MAP_ZOOM_MAX = 16;

/**
 * The zoom at which the shorter side of `viewport` spans `SUMMIT_SPAN_METERS` at `latitude`.
 * Deterministic for a mountain and a viewport, so Reset returns to the view the map opened with.
 */
export function summitZoom(latitude: number, viewport: MapViewport): number {
	const shortSide = Math.max(1, Math.min(viewport.width, viewport.height));
	const metersPerPixel = SUMMIT_SPAN_METERS / shortSide;
	const groundAtZoomZero = (EQUATOR_METERS * Math.cos((latitude * Math.PI) / 180)) / TILE_PIXELS;
	const zoom = Math.log2(groundAtZoomZero / metersPerPixel);

	return Math.min(SUMMIT_ZOOM_MAX, Math.max(SUMMIT_ZOOM_MIN, zoom));
}
