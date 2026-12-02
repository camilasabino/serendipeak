import type { Coordinates } from '../api/contract';
import { normalizeCoordinates, type LngLat } from './coordinates';

/**
 * Where a location inspection stands. The place is stored as a geographic position, never as a
 * pixel, so it stays where the reader put it through every pan, zoom and resize. It is its own
 * state beside the measurement's: the two tools share a view, not a model.
 */
export type InspectionState =
	{ phase: 'inactive' } | { phase: 'awaiting' } | { phase: 'selected'; place: Coordinates };

export const INSPECTION_INACTIVE: InspectionState = { phase: 'inactive' };

/** Enters the mode, waiting for a place. Already inspecting, nothing changes. */
export function startInspection(state: InspectionState): InspectionState {
	return state.phase === 'inactive' ? { phase: 'awaiting' } : state;
}

/**
 * Takes a place, replacing the one before. A position the map cannot hold is ignored, so the state
 * never holds one; nothing is taken outside the mode.
 */
export function selectPlace(state: InspectionState, place: Coordinates): InspectionState {
	if (state.phase === 'inactive') {
		return state;
	}
	const point = normalizeCoordinates(place);

	return point === undefined ? state : { phase: 'selected', place: point };
}

/** The place that is selected; undefined until there is one. */
export function selectedPlace(state: InspectionState): Coordinates | undefined {
	return state.phase === 'selected' ? state.place : undefined;
}

/** The place the map marks, in the order the map takes; undefined until one is selected. */
export function markerOf(state: InspectionState): LngLat | undefined {
	return state.phase === 'selected' ? [state.place.longitude, state.place.latitude] : undefined;
}
