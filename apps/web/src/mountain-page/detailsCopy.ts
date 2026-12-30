import type { Catalog } from '../i18n/catalog';

/** The sheet the edge control opens and closes; its `aria-controls` target. */
export const DETAILS_PANEL_ID = 'stage-details';

/** The edge control itself, which focus falls back to when the sheet it controls is closed. */
export const DETAILS_TOGGLE_ID = 'stage-details-toggle';

/** What the sheet beside the stage holds: a mountain's details, or the atlas's catalog. */
export type DetailsContext = 'mountain' | 'atlas';

export interface DetailsCopy {
	/** The control's own name. It stays the same either way: `aria-expanded` carries the state. */
	label: string;
	/** What pressing the control does now, shown as its tooltip. */
	hide: string;
	show: string;
}

const MOUNTAIN_DETAILS_COPY: Catalog<DetailsCopy> = {
	en: {
		label: 'Mountain details',
		hide: 'Hide mountain details',
		show: 'Show mountain details'
	},
	es: {
		label: 'Detalles de la montaña',
		hide: 'Ocultar detalles de la montaña',
		show: 'Mostrar detalles de la montaña'
	}
};

const ATLAS_DETAILS_COPY: Catalog<DetailsCopy> = {
	en: {
		label: 'Atlas panel',
		hide: 'Hide Atlas panel',
		show: 'Show Atlas panel'
	},
	es: {
		label: 'Panel del atlas',
		hide: 'Ocultar el panel del atlas',
		show: 'Mostrar el panel del atlas'
	}
};

export const DETAILS_COPY: Record<DetailsContext, Catalog<DetailsCopy>> = {
	mountain: MOUNTAIN_DETAILS_COPY,
	atlas: ATLAS_DETAILS_COPY
};

export interface PanelWidthCopy {
	/** The control's own name; `aria-pressed` says whether the sheet is widened. */
	label: string;
	expand: string;
	restore: string;
}

export const PANEL_WIDTH_COPY: Catalog<PanelWidthCopy> = {
	en: {
		label: 'Wide panel',
		expand: 'Widen the panel',
		restore: 'Restore the panel width'
	},
	es: {
		label: 'Panel ancho',
		expand: 'Ampliar el panel',
		restore: 'Restaurar el ancho del panel'
	}
};
