import { formatElevation } from '../formatElevation';
import type { Catalog } from '../i18n/catalog';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import type { MountainPageModel } from './applyPageLoad';
import type { FailureReason } from './pageModel';

export interface ErrorContent {
	title: string;
	message: string;
	retryable: boolean;
}

export interface PageCopy {
	tagline: string;
	description: string;
	// The daily mountain changes the page's content, not its search result: a stable title keeps
	// the home page's appearance in search consistent.
	homeTitle: string;
	notFound: ErrorContent;
	mountainNotFound: ErrorContent;
	loadFailed: ErrorContent;
	retry: string;
	retrying: string;
	revealingToday: string;
	revealingMountain: string;
	goToToday: string;
	dailyCue: string;
	dailyClosingNote: string;
}

export const SITE_NAME = 'SerendiPeak';
export const TODAY_PATH = '/';

export const PAGE_COPY: Catalog<PageCopy> = {
	en: {
		tagline: 'A world of mountains to explore.',
		description:
			'Discover a new mountain every day. Explore peaks around the world through interactive 3D terrain, topographic maps, real photography and a global mountain atlas.',
		homeTitle: `${SITE_NAME} — Discover & Explore Mountains`,
		notFound: { title: 'Page not found', message: "This page doesn't exist.", retryable: false },
		mountainNotFound: {
			title: 'Mountain not found',
			message: "We couldn't find that mountain.",
			retryable: false
		},
		loadFailed: {
			title: "We couldn't load the mountain",
			message: "SerendiPeak couldn't load the mountain right now. Please try again.",
			retryable: true
		},
		retry: 'Try again',
		retrying: 'Trying again…',
		revealingToday: "Revealing today's mountain...",
		revealingMountain: 'Revealing the mountain...',
		goToToday: "Go to today's mountain",
		dailyCue: 'Tomorrow, another mountain.',
		dailyClosingNote: 'A new mountain is chosen every day at 00:00 UTC.'
	},
	es: {
		tagline: 'Un mundo de montañas por explorar.',
		description:
			'Descubre una montaña nueva cada día. Explora cumbres de todo el mundo con terreno 3D interactivo, mapas topográficos, fotografías reales y un atlas mundial de montañas.',
		homeTitle: `${SITE_NAME} — Descubrir y explorar montañas`,
		notFound: {
			title: 'Página no encontrada',
			message: 'Esta página no existe.',
			retryable: false
		},
		mountainNotFound: {
			title: 'Montaña no encontrada',
			message: 'No se encontró esa montaña.',
			retryable: false
		},
		loadFailed: {
			title: 'No se pudo cargar la montaña',
			message: 'SerendiPeak no pudo cargar la montaña en este momento. Inténtalo de nuevo.',
			retryable: true
		},
		retry: 'Reintentar',
		retrying: 'Reintentando…',
		revealingToday: 'Descubriendo la montaña de hoy...',
		revealingMountain: 'Descubriendo la montaña...',
		goToToday: 'Ir a la montaña de hoy',
		dailyCue: 'Mañana, otra montaña.',
		dailyClosingNote: 'Cada día a las 00:00 UTC se elige una montaña nueva.'
	}
};

export function describeFailure(
	reason: FailureReason,
	locale: Locale = DEFAULT_LOCALE
): ErrorContent {
	const copy = PAGE_COPY[locale];

	return reason === 'not-found' ? copy.mountainNotFound : copy.loadFailed;
}

export function documentTitle(title: string): string {
	return `${title} · ${SITE_NAME}`;
}

export function pageTitle(model: MountainPageModel, locale: Locale = DEFAULT_LOCALE): string {
	switch (model.kind) {
		case 'mountain':
			return documentTitle(
				model.preview
					? `Preview: ${model.mountain.name}`
					: `${model.mountain.name} (${formatElevation(model.mountain.elevationMeters, 'metric', locale)})`
			);
		case 'daily':
			return PAGE_COPY[locale].homeTitle;
		case 'error':
			return documentTitle(describeFailure(model.reason, locale).title);
	}
}

// Draft previews are opened from the Studio, in English only.
export const PREVIEW_NOTICE =
	'Preview of the saved draft. This mountain is not published, so visitors cannot see this page.';

export function revealLabel(daily: boolean, locale: Locale = DEFAULT_LOCALE): string {
	const copy = PAGE_COPY[locale];

	return daily ? copy.revealingToday : copy.revealingMountain;
}
