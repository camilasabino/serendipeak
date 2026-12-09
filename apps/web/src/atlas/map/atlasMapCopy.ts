import type { Catalog } from '../../i18n/catalog';

export interface AtlasMapCopy {
	regionLabel: string;
	resetLabel: string;
	failureHint: string;
	exitLabel: string;
}

export const ATLAS_MAP_COPY: Catalog<AtlasMapCopy> = {
	en: {
		regionLabel: 'Topographic atlas',
		resetLabel: 'Reset the map view',
		failureHint: 'The globe and the mountain list are still available.',
		exitLabel: 'Back to the globe'
	},
	es: {
		regionLabel: 'Atlas topográfico',
		resetLabel: 'Restablecer la vista del mapa',
		failureHint: 'El globo y la lista de montañas siguen disponibles.',
		exitLabel: 'Volver al globo'
	}
};

// The switch between the stage's views is written in English only, like the rest of the stage.
export const ATLAS_GLOBE_MODE_TEXT = 'Globe';
export const ATLAS_GLOBE_MODE_LABEL = '3D globe';
