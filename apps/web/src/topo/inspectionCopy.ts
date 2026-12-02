import type { UnitSystem } from '../units/unitSystem';
import { elevationOf, type TerrainElevationState } from './elevation/terrainElevation';
import type { InspectionState } from './inspection';
import { formatCoordinates, formatTerrainElevation } from './inspectionFormat';
import { TOPO_INSPECT_PROMPT } from './topoCopy';

/** What the reader is asked to do; undefined once a place is selected, or while not inspecting. */
export function inspectionPrompt(state: InspectionState): string | undefined {
	return state.phase === 'awaiting' ? TOPO_INSPECT_PROMPT : undefined;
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
