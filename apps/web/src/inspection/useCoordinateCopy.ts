import { useCallback, useEffect, useRef, useState } from 'react';
import type { Coordinates } from '../api/contract';
import { writeToClipboard } from './clipboard';
import { INSPECT_COPIED, INSPECT_COPY_FAILED } from './inspectionCopy';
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
	const [notice, setNotice] = useState('');
	const timer = useRef<number | undefined>(undefined);

	useEffect(() => () => window.clearTimeout(timer.current), []);

	const copyCoordinates = useCallback(async (place: Coordinates) => {
		let outcome = INSPECT_COPIED;
		try {
			await writeToClipboard(formatCoordinates(place).copy);
		} catch {
			outcome = INSPECT_COPY_FAILED;
		}
		window.clearTimeout(timer.current);
		setNotice(outcome);
		timer.current = window.setTimeout(() => setNotice(''), NOTICE_MS);
	}, []);

	return { notice, copyCoordinates };
}
