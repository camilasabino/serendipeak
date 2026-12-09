import type { Catalog } from '../i18n/catalog';

export interface HeaderCopy {
	home: string;
	primaryNavigation: string;
	today: string;
	atlas: string;
	about: string;
	menu: string;
	language: string;
}

export const HEADER_COPY: Catalog<HeaderCopy> = {
	en: {
		home: 'SerendiPeak home',
		primaryNavigation: 'Primary',
		today: 'Today',
		atlas: 'Atlas',
		about: 'About',
		menu: 'Menu',
		language: 'Language'
	},
	es: {
		home: 'Inicio de SerendiPeak',
		primaryNavigation: 'Principal',
		today: 'Hoy',
		atlas: 'Atlas',
		about: 'Acerca de',
		menu: 'Menú',
		language: 'Idioma'
	}
};
