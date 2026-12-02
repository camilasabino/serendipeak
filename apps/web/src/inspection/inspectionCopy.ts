import type { UnitSystem } from '../units/unitSystem';
import { elevationOf, type TerrainElevationState } from './elevation/terrainElevation';
import type { InspectionState } from './inspection';
import { formatCoordinates, formatTerrainElevation } from './inspectionFormat';

export const INSPECT_LABEL = 'Point info';
export const INSPECT_PROMPT =
	'Select a point on the map to view its coordinates and approximate elevation.';
export const INSPECT_HEADING = 'Point info';
export const INSPECT_COORDINATES_LABEL = 'Coordinates';
export const INSPECT_UPDATE_HINT = 'Select another point to update.';
export const INSPECT_LATITUDE_LABEL = 'Latitude';
export const INSPECT_LONGITUDE_LABEL = 'Longitude';
export const INSPECT_DATUM_LABEL = 'WGS 84';
export const INSPECT_ELEVATION_LABEL = 'Approx. terrain elevation';
export const INSPECT_ELEVATION_LOADING = 'Loading elevation…';
export const INSPECT_ELEVATION_UNAVAILABLE = 'Elevation unavailable';
export const INSPECT_CENTER_LABEL = 'Use map center';
export const INSPECT_COPY_NAME = 'Copy coordinates';
export const INSPECT_DONE_LABEL = 'Done';
export const INSPECT_NO_TERRAIN = 'No terrain at the center of the view.';
export const INSPECT_COPIED = 'Coordinates copied';
export const INSPECT_COPY_FAILED = 'Could not copy coordinates';

export const CONTEXT_MENU_LABEL = 'Location actions';
export const CONTEXT_INSPECT_LABEL = 'Point info here';
export const CONTEXT_COPY_LABEL = 'Copy coordinates';

/** What the reader is asked to do; undefined once a place is selected, or while not inspecting. */
export function inspectionPrompt(state: InspectionState): string | undefined {
	return state.phase === 'awaiting' ? INSPECT_PROMPT : undefined;
}

/**
 * What a screen reader hears as the inspection moves on: the prompt, then each place selected, once.
 * Selecting the same place again words the same and is not heard again. The terrain height is said
 * once, as it arrives, after the place it belongs to; while it loads nothing is added, so a lookup
 * is never announced as it begins.
 */
export function inspectionAnnouncement(
	state: InspectionState,
	elevation: TerrainElevationState = { phase: 'idle' },
	system: UnitSystem = 'metric'
): string {
	if (state.phase !== 'selected') {
		return inspectionPrompt(state) ?? '';
	}
	const place = `Selected location: ${formatCoordinates(state.place).spoken}`;
	const height = elevationOf(elevation, state.place);
	if (height.phase === 'available') {
		return `${place}. Approximate terrain elevation ${formatTerrainElevation(height.meters, system).spoken}`;
	}

	return height.phase === 'unavailable' ? `${place}. Terrain elevation unavailable` : place;
}
