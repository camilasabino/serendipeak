import type { Catalog } from '../i18n/catalog';

interface ReliefCopy {
	profileCaption: string;
	source: string;
	west: string;
	east: string;
	/** The 12 km the cut spans, in each of the reader's systems. */
	span: { metric: string; imperial: string };
}

export const RELIEF_COPY: Catalog<ReliefCopy> = {
	en: {
		profileCaption: 'Profile through the summit, true scale.',
		source: 'Relief: Mapterhorn',
		west: 'W',
		east: 'E',
		span: { metric: '12 km', imperial: '7.5 mi' }
	},
	es: {
		profileCaption: 'Perfil por la cumbre, a escala real.',
		source: 'Relieve: Mapterhorn',
		west: 'O',
		east: 'E',
		span: { metric: '12 km', imperial: '7,5 mi' }
	}
};

export const RELIEF_SOURCE_URL = 'https://mapterhorn.com/attribution';
