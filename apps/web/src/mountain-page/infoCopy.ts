import type { Catalog } from '../i18n/catalog';

export interface InfoCopy {
	/** Read before the figure by assistive technology; the glyph says it visually. */
	elevation: string;
	region: string;
	countries: (count: number) => string;
	continent: string;
	coordinates: string;
	onGoogleMaps: (coordinates: string) => string;
	readMore: string;
	showLess: string;
}

export const INFO_COPY: Catalog<InfoCopy> = {
	en: {
		elevation: 'Elevation',
		region: 'Region',
		countries: (count) => (count === 1 ? 'Country' : 'Countries'),
		continent: 'Continent',
		coordinates: 'Coordinates',
		onGoogleMaps: (coordinates) => `${coordinates} on Google Maps`,
		readMore: 'Read more',
		showLess: 'Show less'
	},
	es: {
		elevation: 'Altitud',
		region: 'Región',
		countries: (count) => (count === 1 ? 'País' : 'Países'),
		continent: 'Continente',
		coordinates: 'Coordenadas',
		onGoogleMaps: (coordinates) => `${coordinates} en Google Maps`,
		readMore: 'Leer más',
		showLess: 'Mostrar menos'
	}
};
