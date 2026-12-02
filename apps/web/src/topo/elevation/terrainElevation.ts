import type { Coordinates } from '../../api/contract';

/**
 * Where the lookup of a place's terrain height stands. It is a state beside the inspection's, not
 * part of it: the place is known the moment it is picked, its height whenever the lookup returns,
 * and each outcome says which place it is for so that no place is ever shown another's height.
 * Heights are meters, whatever unit the reader has chosen.
 */
export type TerrainElevationState =
	| { phase: 'idle' }
	| { phase: 'loading'; place: Coordinates }
	| { phase: 'available'; place: Coordinates; meters: number }
	| { phase: 'unavailable'; place: Coordinates };

export type PlaceElevation = Exclude<TerrainElevationState, { phase: 'idle' }>;

export const TERRAIN_ELEVATION_IDLE: TerrainElevationState = { phase: 'idle' };

export function sameCoordinates(a: Coordinates, b: Coordinates): boolean {
	return a.latitude === b.latitude && a.longitude === b.longitude;
}

/**
 * What to show for a selected place: its own outcome, or loading while the state still belongs to
 * another place or has not started, which is how a card drawn between two updates stays truthful.
 */
export function elevationOf(state: TerrainElevationState, place: Coordinates): PlaceElevation {
	return state.phase !== 'idle' && sameCoordinates(state.place, place)
		? state
		: { phase: 'loading', place };
}
