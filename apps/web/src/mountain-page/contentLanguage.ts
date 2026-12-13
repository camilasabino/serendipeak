import type { FallbackField, Mountain } from '../api/contract';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';

/** How much of a mountain's editorial text a page shows in the language it was not asked in. */
export type Untranslated = 'none' | 'some' | 'all';

/**
 * The language one editorial text of a mountain is written in. A document without `contentLocale`
 * was read without a named language, which only English answers, so it is English even on another
 * language's page (an API that predates localized reads answers that way too). A text listed as a
 * fallback is the English original.
 */
export function editorialLanguage(mountain: Mountain, field: FallbackField): Locale {
	if (mountain.fallbackFields?.includes(field)) {
		return DEFAULT_LOCALE;
	}

	return mountain.contentLocale ?? DEFAULT_LOCALE;
}

/** Whether the page should say that its mountain's texts are not, or not all, in its language. */
export function untranslatedText(mountain: Mountain, page: Locale): Untranslated {
	const fields: FallbackField[] = ['summary', 'description'];
	const present = fields.filter((field) => mountain[field] !== undefined);
	const foreign = present.filter((field) => editorialLanguage(mountain, field) !== page);

	if (foreign.length === 0) {
		return 'none';
	}

	return foreign.length === present.length ? 'all' : 'some';
}

/**
 * Whether a mountain's page in a language is a translated page. A page in a language the mountain
 * has no published translation for shows its English text, and is offered to the reader without
 * being offered to search engines.
 */
export function hasPublishedTranslation(mountain: Mountain, page: Locale): boolean {
	return page === DEFAULT_LOCALE || mountain.contentLocale === page;
}
