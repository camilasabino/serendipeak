import type { Catalog } from '../i18n/catalog';

export const DISCOVERIES_PATH = '/discoveries';

export interface DiscoveriesCopy {
	linkLabel: string;
	heading: string;
	eyebrow: string;
	lede: string;
	description: string;
	unlistedEntry: string;
	unlistedDetail: string;
	paginationLabel: string;
	older: string;
	newest: string;
	emptyTitle: string;
	emptyMessage: string;
	todayAction: string;
	noOlderTitle: string;
	noOlderMessage: string;
	loadFailedTitle: string;
	loadFailedMessage: string;
	retry: string;
}

export const DISCOVERIES_COPY: Catalog<DiscoveriesCopy> = {
	en: {
		linkLabel: 'Past discoveries',
		heading: 'Past discoveries',
		eyebrow: 'Mountain of the day',
		lede: 'Revisit the mountains featured on SerendiPeak, one day at a time.',
		description:
			'Every mountain featured as the SerendiPeak mountain of the day, newest first: revisit past discoveries, one day at a time.',
		unlistedEntry: 'No longer listed',
		unlistedDetail: 'This mountain is no longer part of the collection.',
		paginationLabel: 'Archive pages',
		older: 'Older discoveries',
		newest: 'Latest discoveries',
		emptyTitle: 'No past discoveries yet',
		emptyMessage: "Each day's mountain joins the archive once its day is over.",
		todayAction: "See today's mountain",
		noOlderTitle: 'No earlier discoveries',
		noOlderMessage: 'The archive does not go back further than this.',
		loadFailedTitle: "We couldn't load past discoveries",
		loadFailedMessage: "SerendiPeak couldn't load the archive right now. Please try again.",
		retry: 'Try again'
	},
	es: {
		linkLabel: 'Descubrimientos anteriores',
		heading: 'Descubrimientos anteriores',
		eyebrow: 'Montaña del día',
		lede: 'Vuelve a recorrer las montañas destacadas en SerendiPeak, día por día.',
		description:
			'Todas las montañas del día de SerendiPeak, de la más reciente a la más antigua: vuelve a recorrer los descubrimientos anteriores, día por día.',
		unlistedEntry: 'Ya no figura',
		unlistedDetail: 'Esta montaña ya no forma parte de la colección.',
		paginationLabel: 'Páginas del archivo',
		older: 'Descubrimientos más antiguos',
		newest: 'Últimos descubrimientos',
		emptyTitle: 'Todavía no hay descubrimientos anteriores',
		emptyMessage: 'La montaña de cada día pasa al archivo cuando termina su día.',
		todayAction: 'Ver la montaña de hoy',
		noOlderTitle: 'No hay descubrimientos más antiguos',
		noOlderMessage: 'El archivo no llega más atrás.',
		loadFailedTitle: 'No se pudieron cargar los descubrimientos anteriores',
		loadFailedMessage: 'SerendiPeak no pudo cargar el archivo en este momento. Inténtalo de nuevo.',
		retry: 'Reintentar'
	}
};
