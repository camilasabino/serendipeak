import type { UnitSystem } from '../units/unitSystem';
import { pathOf, type MeasurementState } from './measurement';
import { describeMeasuredDistance } from './measurementFormat';
import {
	TOPO_MEASURE_FINISHED,
	TOPO_MEASURE_FIRST,
	TOPO_MEASURE_NEXT,
	TOPO_MEASURE_RESULT_LABEL
} from './topoCopy';

/** What the reader is asked to do next; undefined once there is a total to show, or while not measuring. */
export function measurementPrompt(state: MeasurementState): string | undefined {
	if (state.phase === 'first') return TOPO_MEASURE_FIRST;
	if (state.phase === 'extending' && state.path.legsKm.length === 0) return TOPO_MEASURE_NEXT;

	return undefined;
}

/** The legs of the path, counted: "1 segment", "3 segments". */
export function describeSegments(count: number): string {
	return `${count} ${count === 1 ? 'segment' : 'segments'}`;
}

/**
 * What a screen reader hears as the measurement moves on: the prompt, then the total in the reader's
 * units with the segments it adds up, once there is one. It changes only with a place, an undo, a
 * finish or a unit change, never as the pointer moves.
 */
export function measurementAnnouncement(state: MeasurementState, system: UnitSystem): string {
	const path = pathOf(state);
	if (!path || path.legsKm.length === 0) {
		return measurementPrompt(state) ?? '';
	}
	const total = `${TOPO_MEASURE_RESULT_LABEL}: ${describeMeasuredDistance(path.distanceKm, system).spoken}, ${describeSegments(path.legsKm.length)}`;

	return state.phase === 'finished' ? `${TOPO_MEASURE_FINISHED}. ${total}` : total;
}
