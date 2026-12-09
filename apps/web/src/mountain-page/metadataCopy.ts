import type { Catalog } from '../i18n/catalog';

export interface MetadataCopy {
	brandImageAlt: string;
	mountainCardAlt: string;
	/** Describes a mountain that has no summary of its own. */
	fallbackDescription: (name: string, elevation: string, place: string) => string;
}

export const METADATA_COPY: Catalog<MetadataCopy> = {
	en: {
		brandImageAlt: 'The SerendiPeak symbol: concentric contour lines around a summit',
		mountainCardAlt:
			'SerendiPeak: white and copper contour lines rise to a summit on a dark background',
		fallbackDescription: (name, elevation, place) =>
			`${name} rises ${elevation} in ${place}. Discover it on SerendiPeak.`
	},
	es: {
		brandImageAlt:
			'El símbolo de SerendiPeak: curvas de nivel concéntricas alrededor de una cumbre',
		mountainCardAlt:
			'SerendiPeak: curvas de nivel blancas y cobrizas ascienden hasta una cumbre sobre un fondo oscuro',
		fallbackDescription: (name, elevation, place) =>
			`${name} alcanza ${elevation} de altitud en ${place}. Descubre esta montaña en SerendiPeak.`
	}
};
