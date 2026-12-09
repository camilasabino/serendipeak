import type { Catalog } from '../i18n/catalog';

export interface FooterCopy {
	/** Precedes the author's name, which is linked on its own. */
	createdBy: string;
}

export const FOOTER_COPY: Catalog<FooterCopy> = {
	en: { createdBy: 'Created by' },
	es: { createdBy: 'Creado por' }
};
