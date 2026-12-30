import type { Catalog } from '../../i18n/catalog';

export interface AtlasMapCopy {
	regionLabel: string;
	resetLabel: string;
	failureHint: string;
	exitLabel: string;
	/** The accessible name of the mode switch's 3D half, which on the atlas is a globe. */
	globeModeLabel: string;
}

export const ATLAS_MAP_COPY: Catalog<AtlasMapCopy> = {
	en: {
		regionLabel: 'Topographic atlas',
		resetLabel: 'Reset the map view',
		failureHint: 'The globe and the mountain list are still available.',
		exitLabel: 'Back to the globe',
		globeModeLabel: '3D globe'
	},
	es: {
		regionLabel: 'Atlas topográfico',
		resetLabel: 'Restablecer la vista del mapa',
		failureHint: 'El globo y la lista de montañas siguen disponibles.',
		exitLabel: 'Volver al globo',
		globeModeLabel: 'Globo 3D'
	}
};
