import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coordinates } from '../api/contract';
import { useCopy } from '../i18n/catalog';
import { writeToClipboard } from './clipboard';
import { INSPECTION_COPY } from './inspectionCopy';
import { formatCoordinates } from './inspectionFormat';

const NOTICE_MS = 2000;

/**
 * Copies a place from the context menu, where there is no card to say how it went: `notice` words the
 * outcome for a moment. It only writes the coordinates; no tool starts and nothing is looked up.
 */
export function useCoordinateCopy(): {
	notice: string;
	copyCoordinates: (place: Coordinates) => Promise<void>;
} {
	const copy = useCopy(INSPECTION_COPY);
	// The outcome, not its words, so a notice on screen follows a change of language.
	const [outcome, setOutcome] = useState<'copied' | 'copyFailed'>();
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	const copyCoordinates = useCallback(async (place: Coordinates) => {
		let result: 'copied' | 'copyFailed' = 'copied';
		try {
			await writeToClipboard(formatCoordinates(place).copy);
		} catch {
			result = 'copyFailed';
		}
		window.clearTimeout(timer.current);
		setOutcome(result);
		timer.current = window.setTimeout(() => setOutcome(undefined), NOTICE_MS);
	}, []);

	return { notice: outcome ? copy[outcome] : '', copyCoordinates };
}
