import { useSyncExternalStore } from 'react';

/** The query under which MountainInfoPanel.module.css stacks the sheet and reorders its parts. */
const STACKED_SHEET_QUERY = '(max-width: 55.99rem)';

/** False on the server, so the document arrives in the order of the floating sheet. */
export function useStackedSheet(): boolean {
	return useSyncExternalStore(watch, stackedNow, () => false);
}

function watch(onChange: () => void): () => void {
	const query = matchMedia(STACKED_SHEET_QUERY);
	query.addEventListener('change', onChange);

	return () => query.removeEventListener('change', onChange);
}

function stackedNow(): boolean {
	return matchMedia(STACKED_SHEET_QUERY).matches;
}
