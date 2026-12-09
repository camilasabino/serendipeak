import type { Catalog } from '../i18n/catalog';

export interface PhotoCopy {
	alt: (mountainName: string) => string;
	viewFullscreen: string;
	about: string;
	close: string;
	/** Precedes the photographer's name, which is linked on its own. */
	photoBy: string;
}

export const PHOTO_COPY: Catalog<PhotoCopy> = {
	en: {
		alt: (mountainName) => `Photograph of ${mountainName}`,
		viewFullscreen: 'View photo fullscreen',
		about: 'About this photo',
		close: 'Close',
		photoBy: 'Photo by'
	},
	es: {
		alt: (mountainName) => `Fotografía de ${mountainName}`,
		viewFullscreen: 'Ver la fotografía en pantalla completa',
		about: 'Acerca de esta fotografía',
		close: 'Cerrar',
		photoBy: 'Fotografía de'
	}
};
