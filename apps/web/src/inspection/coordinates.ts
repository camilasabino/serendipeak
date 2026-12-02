import type { Coordinates } from '../api/contract';

/** Longitude, latitude: the order GeoJSON and the map take. */
export type LngLat = readonly [longitude: number, latitude: number];

/**
 * A place a map or a globe can report, with its longitude as the equivalent within [-180, 180).
 * Undefined for a position that is not finite or lies beyond the poles.
 */
export function normalizeCoordinates({
	latitude,
	longitude
}: Coordinates): Coordinates | undefined {
	if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90) {
		return undefined;
	}

	// A longitude already in range is kept to the digit: wrapping would nudge it by rounding.
	return {
		latitude,
		longitude: longitude >= -180 && longitude < 180 ? longitude : wrapLongitude(longitude)
	};
}

function wrapLongitude(longitude: number): number {
	return ((((longitude + 180) % 360) + 360) % 360) - 180;
}
