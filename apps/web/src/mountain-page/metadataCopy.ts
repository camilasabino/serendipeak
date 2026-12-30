import type { Catalog } from '../i18n/catalog';

export interface MetadataCopy {
	brandImageAlt: string;
	mountainCardAlt: string;
	/** Describes a mountain that has no summary of its own. */
	fallbackDescription: (name: string, elevation: string, place: string) => string;
}

export const METADATA_COPY: Catalog<MetadataCopy> = {
	en: {
		brandImageAlt:
			'The SerendiPeak symbol: two peaks, one pale and one ochre, with an S-shaped pass between them',
		mountainCardAlt:
			'SerendiPeak: the logo beside a mountain seen from above, engraved in pale lines on a dark background',
		fallbackDescription: (name, elevation, place) =>
			`${name} rises ${elevation} in ${place}. Discover it on SerendiPeak.`
	},
	es: {
		brandImageAlt:
			'El símbolo de SerendiPeak: dos cumbres, una clara y otra ocre, con un paso en forma de S entre ellas',
		mountainCardAlt:
			'SerendiPeak: el logotipo junto a una montaña vista desde arriba, grabada en trazos claros sobre un fondo oscuro',
		fallbackDescription: (name, elevation, place) =>
			`${name} alcanza ${elevation} de altitud en ${place}. Descubre esta montaña en SerendiPeak.`
	}
};
