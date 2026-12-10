import type { Catalog } from '../i18n/catalog';
import type { Untranslated } from './contentLanguage';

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
	/** Said before texts that are not, or not all, in the page's language. */
	untranslated: Readonly<Record<Exclude<Untranslated, 'none'>, string>>;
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
		showLess: 'Show less',
		untranslated: {
			all: 'This information is not yet available in English.',
			some: 'Some of this information is not yet available in English.'
		}
	},
	es: {
		elevation: 'Altitud',
		region: 'Región',
		countries: (count) => (count === 1 ? 'País' : 'Países'),
		continent: 'Continente',
		coordinates: 'Coordenadas',
		onGoogleMaps: (coordinates) => `${coordinates} en Google Maps`,
		readMore: 'Leer más',
		showLess: 'Mostrar menos',
		untranslated: {
			all: 'Esta información aún no está disponible en español.',
			some: 'Parte de esta información aún no está disponible en español.'
		}
	}
};
