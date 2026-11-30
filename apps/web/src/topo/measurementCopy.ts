import type { UnitSystem } from '../units/unitSystem';
import type { MeasurementState } from './measurement';
import { describeMeasuredDistance } from './measurementFormat';
import { TOPO_MEASURE_FIRST, TOPO_MEASURE_RESULT_LABEL, TOPO_MEASURE_SECOND } from './topoCopy';

/** What the reader is asked to do next; undefined once the result is in, or while not measuring. */
export function measurementPrompt(state: MeasurementState): string | undefined {
	if (state.phase === 'first') return TOPO_MEASURE_FIRST;
	if (state.phase === 'second') return TOPO_MEASURE_SECOND;

	return undefined;
}

/** What a screen reader hears as the measurement moves on: the prompt, then the result in the reader's units. */
export function measurementAnnouncement(state: MeasurementState, system: UnitSystem): string {
	if (state.phase === 'complete') {
		return `${TOPO_MEASURE_RESULT_LABEL}: ${describeMeasuredDistance(state.distanceKm, system).spoken}`;
	}

	return measurementPrompt(state) ?? '';
}
