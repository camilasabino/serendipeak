import type { Coordinates } from '../../api/contract';

/**
 * Where the map's inspection gets the ground height of a place. The card knows nothing of tiles,
 * providers or their datum: a source answers in meters, an estimate of the terrain surface, never
 * a surveyed height, so another provider can replace the one behind it without touching the card.
 */
export interface TerrainElevationSource {
	/**
	 * Meters, or undefined where the source holds no ground at the place (open sea, past the poles).
	 * Rejects when the lookup could not be made, and rejects with the signal's reason once aborted.
	 */
	elevationAt(place: Coordinates, signal: AbortSignal): Promise<number | undefined>;
}
