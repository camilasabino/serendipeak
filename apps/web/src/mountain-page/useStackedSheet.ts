import { useSyncExternalStore } from 'react';

/** The query under which MountainInfoPanel.module.css stacks the sheet and reorders its parts. */
const STACKED_SHEET_QUERY = '(max-width: 55.99rem)';

/** The stacked widths at which that stylesheet still sets the photograph beside the text. */
const TABLET_COLUMNS_QUERY = '(min-width: 40rem) and (max-width: 55.99rem)';

/** False on the server, so the document arrives in the order of the floating sheet. */
export function useStackedSheet(): boolean {
	return useMediaQuery(STACKED_SHEET_QUERY);
}

export function useTabletColumns(): boolean {
	return useMediaQuery(TABLET_COLUMNS_QUERY);
}

function useMediaQuery(media: string): boolean {
	return useSyncExternalStore(
		(onChange) => {
			const query = matchMedia(media);
			query.addEventListener('change', onChange);

			return () => query.removeEventListener('change', onChange);
		},
		() => matchMedia(media).matches,
		() => false
	);
}
