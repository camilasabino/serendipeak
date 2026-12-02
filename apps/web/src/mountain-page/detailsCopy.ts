/** The sheet the edge control opens and closes; its `aria-controls` target. */
export const DETAILS_PANEL_ID = 'stage-details';

/** The edge control itself, which focus falls back to when the sheet it controls is closed. */
export const DETAILS_TOGGLE_ID = 'stage-details-toggle';

/** What the sheet beside the stage holds: a mountain's details, or the atlas's catalog. */
export type DetailsContext = 'mountain' | 'atlas';

interface DetailsCopy {
	/** The control's own name. It stays the same either way: `aria-expanded` carries the state. */
	label: string;
	/** What pressing the control does now, shown as its tooltip. */
	hide: string;
	show: string;
}

export const DETAILS_COPY: Record<DetailsContext, DetailsCopy> = {
	mountain: {
		label: 'Mountain details',
		hide: 'Hide mountain details',
		show: 'Show mountain details'
	},
	atlas: { label: 'Atlas panel', hide: 'Hide Atlas panel', show: 'Show Atlas panel' }
};
