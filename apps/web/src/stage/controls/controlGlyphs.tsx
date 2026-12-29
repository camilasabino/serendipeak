import type { ReactNode } from 'react';

// The one definition of every toolbar glyph. The buttons and the navigation guide both draw from
// here, so changing an icon cannot leave an obsolete copy in the help.

export const ZOOM_IN_GLYPH: ReactNode = <path d="M12 5v14M5 12h14" />;

export const ZOOM_OUT_GLYPH: ReactNode = <path d="M5 12h14" />;

// The attribute lets the day's title tell a return to the opening view from any other movement.
export const RESET_GLYPH: ReactNode = (
	<>
		<circle cx="12" cy="12" r="5" data-returns-home="" />
		<path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" />
	</>
);

export const SURROUNDINGS_GLYPH: ReactNode = (
	<>
		<path d="M4 8.5V4h4.5M15.5 4H20v4.5M4 15.5V20h4.5M15.5 20H20v-4.5" />
		<circle cx="9.2" cy="14.2" r="1.6" />
		<circle cx="14.8" cy="9.8" r="1.6" />
	</>
);

export const MEASURE_GLYPH: ReactNode = (
	<>
		<path d="M3.5 15.5l12-12 5 5-12 12z" />
		<path d="M6.5 12.5l2 2M9.5 9.5l2 2M12.5 6.5l2 2" />
	</>
);

export const INSPECT_GLYPH: ReactNode = (
	<>
		<circle cx="12" cy="12" r="9" />
		<path d="M12 11v5.5M12 7.8v.01" />
	</>
);

/** Copy: a sheet and the one behind it. Drawn by the card's copy button; the guide has no row for it. */
export const COPY_GLYPH: ReactNode = (
	<>
		<rect x="9" y="9" width="11" height="11" rx="2" />
		<path d="M5 15V6a2 2 0 0 1 2-2h9" />
	</>
);

export const MORE_GLYPH: ReactNode = <path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="3.2" />;

export const CLOSE_GLYPH: ReactNode = <path d="M6 6l12 12M18 6L6 18" />;

export const PAUSE_GLYPH: ReactNode = <path d="M9 6v12M15 6v12" />;

export const ROTATE_GLYPH: ReactNode = (
	<>
		<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
		<path d="M19.5 3.5v4h-4" />
	</>
);

export const ORBIT_GLYPH: ReactNode = (
	<>
		<path d="M17.5 12.2A10 4 0 1 1 6.5 12.2" />
		<path d="M7.5 15 12 5l4.5 10" />
		<path d="M4.2 11 6.5 12.2 5 14.3" />
	</>
);

export function markersGlyph(shown: boolean): ReactNode {
	return (
		<>
			<path d="M12 21s-6-5.2-6-10a6 6 0 0 1 12 0c0 4.8-6 10-6 10z" />
			<circle cx="12" cy="11" r="2.1" />
			{!shown && <path d="M4 4l16 16" />}
		</>
	);
}

export function fullscreenGlyph(active: boolean): ReactNode {
	return active ? (
		<path d="M9 3.5v5.5H3.5M15 3.5v5.5h5.5M9 20.5V15H3.5M15 20.5V15h5.5" />
	) : (
		<path d="M3.5 9V3.5H9M20.5 9V3.5H15M3.5 15v5.5H9M20.5 15v5.5H15" />
	);
}

/** `active` is one finger moving the map now; like its label, the glyph names what pressing does next. */
export function oneFingerGlyph(active: boolean): ReactNode {
	return active ? (
		<path d="M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4" />
	) : (
		<>
			<circle cx="6" cy="12" r="2.5" />
			<path d="M10.5 12H20M17 9l3 3-3 3" />
		</>
	);
}
