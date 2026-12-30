import { useSyncExternalStore } from 'react';

/** A phone either way up: the stage is too small for every control to stand on it at once. */
const COMPACT_QUERY = '(max-width: 39.99rem), (max-width: 55.99rem) and (max-height: 32rem)';

export function useCompactControls(): boolean {
	return useSyncExternalStore(watch, compactNow, () => false);
}

function watch(onChange: () => void): () => void {
	const query = matchMedia(COMPACT_QUERY);
	query.addEventListener('change', onChange);

	return () => query.removeEventListener('change', onChange);
}

function compactNow(): boolean {
	return matchMedia(COMPACT_QUERY).matches;
}
