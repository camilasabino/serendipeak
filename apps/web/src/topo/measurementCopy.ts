import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import type { UnitSystem } from '../units/unitSystem';
import { pathOf, type MeasurementState } from './measurement';
import { describeMeasuredDistance } from './measurementFormat';
import { TOPO_COPY } from './topoCopy';

/** What the reader is asked to do next; undefined once there is a total to show, or while not measuring. */
export function measurementPrompt(
	state: MeasurementState,
	locale: Locale = DEFAULT_LOCALE
): string | undefined {
	const { measure } = TOPO_COPY[locale];
	if (state.phase === 'first') return measure.first;
	if (state.phase === 'extending' && state.path.legsKm.length === 0) return measure.next;

	return undefined;
}

/** The legs of the path, counted: "1 segment", "3 segments". */
export function describeSegments(count: number, locale: Locale = DEFAULT_LOCALE): string {
	return TOPO_COPY[locale].measure.segments(count);
}

/**
 * What a screen reader hears as the measurement moves on: the prompt, then the total in the reader's
 * units with the segments it adds up, once there is one. It changes only with a place, an undo, a
 * finish or a change of units or language, never as the pointer moves.
 */
export function measurementAnnouncement(
	state: MeasurementState,
	system: UnitSystem,
	locale: Locale = DEFAULT_LOCALE
): string {
	const path = pathOf(state);
	if (!path || path.legsKm.length === 0) {
		return measurementPrompt(state, locale) ?? '';
	}
	const { measure } = TOPO_COPY[locale];
	const distance = describeMeasuredDistance(path.distanceKm, system, locale);
	const total = `${measure.total}: ${distance.spoken}, ${describeSegments(path.legsKm.length, locale)}`;

	return state.phase === 'finished' ? `${measure.finished}. ${total}` : total;
}
