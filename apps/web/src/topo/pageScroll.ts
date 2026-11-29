import { useSyncExternalStore } from 'react';

// One-finger drags scroll the page wherever the stage sits in the page's flow: on touch screens
// below the split layout's breakpoint (56rem in StageLayout.module.css).
export const SCROLLING_PAGE_QUERY = '(pointer: coarse) and (max-width: 55.99rem)';

function subscribe(onChange: () => void): () => void {
	const query = matchMedia(SCROLLING_PAGE_QUERY);
	query.addEventListener('change', onChange);

	return () => query.removeEventListener('change', onChange);
}

/** Whether a finger on the map, outside fullscreen, belongs to the page's scrolling. */
export function useTouchScrollsPage(): boolean {
	return useSyncExternalStore(
		subscribe,
		() => matchMedia(SCROLLING_PAGE_QUERY).matches,
		() => false
	);
}
