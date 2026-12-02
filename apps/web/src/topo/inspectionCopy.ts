import type { InspectionState } from './inspection';
import { formatCoordinates } from './inspectionFormat';
import { TOPO_INSPECT_PROMPT } from './topoCopy';

/** What the reader is asked to do; undefined once a place is selected, or while not inspecting. */
export function inspectionPrompt(state: InspectionState): string | undefined {
	return state.phase === 'awaiting' ? TOPO_INSPECT_PROMPT : undefined;
}

/**
 * What a screen reader hears as the inspection moves on: the prompt, then each place selected, once.
 * Selecting the same place again words the same and is not heard again.
 */
export function inspectionAnnouncement(state: InspectionState): string {
	if (state.phase === 'selected') {
		return `Selected location: ${formatCoordinates(state.place).spoken}`;
	}

	return inspectionPrompt(state) ?? '';
}
