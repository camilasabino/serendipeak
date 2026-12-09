import type { Catalog } from '../i18n/catalog';

export type ExploreFailure = 'unreachable' | 'no-eligible-mountains' | 'api-error';

export interface ExploreCopy {
	label: string;
	busy: string;
	failures: Readonly<Record<ExploreFailure, string>>;
}

export const EXPLORE_COPY: Catalog<ExploreCopy> = {
	en: {
		label: 'Explore another',
		busy: 'Exploring…',
		failures: {
			unreachable: 'Mountain data is unavailable right now. Try again.',
			'no-eligible-mountains': 'No mountain is available right now.',
			'api-error': 'Another mountain could not be loaded. Try again.'
		}
	},
	es: {
		label: 'Explorar otra montaña',
		busy: 'Explorando…',
		failures: {
			unreachable:
				'Los datos de las montañas no están disponibles en este momento. Inténtalo de nuevo.',
			'no-eligible-mountains': 'No hay ninguna montaña disponible en este momento.',
			'api-error': 'No se pudo cargar otra montaña. Inténtalo de nuevo.'
		}
	}
};
