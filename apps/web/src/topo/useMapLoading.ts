import { useLayoutEffect, useMemo, useState } from 'react';

export interface MapLoading {
	/** The map has nothing coherent to show: its code, its style or its first view is still due. */
	pending: boolean;
	report: (pending: boolean) => void;
}

/**
 * Whether the stage's map is still due, held above it so that one loader covers the wait for its code
 * and for its view. Pending is where it starts and what a map leaves behind, so the next one is
 * covered before it exists.
 */
export function useMapLoading(): MapLoading {
	const [pending, report] = useState(true);

	return useMemo(() => ({ pending, report }), [pending]);
}

/** Tells the stage, before anything is painted, whether what it shows in the map's place is due. */
export function useReportMapLoading(pending: boolean, report: (pending: boolean) => void): void {
	useLayoutEffect(() => {
		report(pending);
		return () => report(true);
	}, [pending, report]);
}
