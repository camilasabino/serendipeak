import type { Catalog } from '../i18n/catalog';

export interface ShareCopy {
	share: string;
	copyLink: string;
	shared: string;
	copied: string;
	copyFailed: string;
	shareButton: (title: string) => string;
	fallbackLabel: (title: string) => string;
}

export const SHARE_COPY: Catalog<ShareCopy> = {
	en: {
		share: 'Share',
		copyLink: 'Copy link',
		shared: 'Link shared.',
		copied: 'Link copied.',
		copyFailed: "Couldn't copy the link. You can copy it from here:",
		shareButton: (title) => `Share ${title}`,
		fallbackLabel: (title) => `Link to ${title}`
	},
	es: {
		share: 'Compartir',
		copyLink: 'Copiar enlace',
		shared: 'Enlace compartido.',
		copied: 'Enlace copiado.',
		copyFailed: 'No se pudo copiar el enlace. Puedes copiarlo desde aquí:',
		shareButton: (title) => `Compartir ${title}`,
		fallbackLabel: (title) => `Enlace a ${title}`
	}
};
