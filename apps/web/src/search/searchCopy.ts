import type { Catalog } from '../i18n/catalog';
import type { IndexFailure } from '../mountain-index/MountainIndexStore';

export interface SearchCopy {
	button: string;
	/** Completes the button's accessible name after its visible label. */
	buttonSuffix: string;
	dialogTitle: string;
	inputLabel: string;
	inputPlaceholder: string;
	resultsLabel: string;
	close: string;
	retry: string;
	hintMove: string;
	hintOpen: string;
	hintClose: string;
	loading: string;
	failures: Readonly<Record<IndexFailure, string>>;
	prompt: (total: number) => string;
	results: (count: number, query: string) => string;
}

export const SEARCH_COPY: Catalog<SearchCopy> = {
	en: {
		button: 'Search',
		buttonSuffix: ' mountains',
		dialogTitle: 'Search mountains',
		inputLabel: 'Mountain name',
		inputPlaceholder: 'For example, Aconcagua',
		resultsLabel: 'Matching mountains',
		close: 'Close',
		retry: 'Try again',
		hintMove: 'Move',
		hintOpen: 'Open',
		hintClose: 'Close',
		loading: 'Loading mountains…',
		failures: {
			unreachable: 'Mountain data is unavailable right now.',
			'api-error': 'The mountains could not be loaded.'
		},
		prompt: (total) => {
			if (total === 0) {
				return 'No mountains are available to search yet.';
			}

			return total === 1 ? 'Type to search 1 mountain.' : `Type to search ${total} mountains.`;
		},
		results: (count, query) => {
			if (count === 0) {
				return `No mountain matches “${query.trim()}”.`;
			}

			return count === 1 ? '1 mountain found.' : `${count} mountains found.`;
		}
	},
	es: {
		button: 'Buscar',
		buttonSuffix: ' montañas',
		dialogTitle: 'Buscar montañas',
		inputLabel: 'Nombre de la montaña',
		inputPlaceholder: 'Por ejemplo, Aconcagua',
		resultsLabel: 'Montañas coincidentes',
		close: 'Cerrar',
		retry: 'Reintentar',
		hintMove: 'Mover',
		hintOpen: 'Abrir',
		hintClose: 'Cerrar',
		loading: 'Cargando montañas…',
		failures: {
			unreachable: 'Los datos de las montañas no están disponibles en este momento.',
			'api-error': 'No se pudieron cargar las montañas.'
		},
		prompt: (total) => {
			if (total === 0) {
				return 'Todavía no hay montañas para buscar.';
			}

			return total === 1
				? 'Escribe para buscar en 1 montaña.'
				: `Escribe para buscar entre ${total} montañas.`;
		},
		results: (count, query) => {
			if (count === 0) {
				return `Ninguna montaña coincide con “${query.trim()}”.`;
			}

			return count === 1 ? '1 montaña encontrada.' : `${count} montañas encontradas.`;
		}
	}
};
