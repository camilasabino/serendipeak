import { isIndexable, type LocaleStages } from '../i18n/availability';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../i18n/locales';
import { localizedPath } from '../i18n/paths';

/** One entry of a page's `hreflang` set: a language, or the address for readers of none. */
export interface LanguageAlternate {
	hrefLang: Locale | 'x-default';
	href: string;
}

/** The absolute address of a site path in a language. */
export function localizedUrl(origin: string, path: string, locale: Locale): string {
	return `${origin}${localizedPath(path, locale)}`;
}

/**
 * The languages a page is indexed in: the default one, and every other whose stage is public and
 * in which the page's content exists (`translatedIn`, absent for a page that is all interface).
 * The sitemap and the page's own `hreflang` links both read this list, so the two sides of a pair
 * can never disagree about which pages exist.
 */
export function indexableLocales(
	stages: LocaleStages,
	translatedIn?: readonly Locale[]
): readonly Locale[] {
	return LOCALES.filter(
		(locale) =>
			locale === DEFAULT_LOCALE ||
			(isIndexable(locale, stages) && (translatedIn === undefined || translatedIn.includes(locale)))
	);
}

export interface AlternatesRequest {
	/** Absent when the site origin is not configured: no absolute URL is then published. */
	origin: string | null;
	/** The page's path without a language prefix, and without a query. */
	path: string;
	locale: Locale;
	stages: LocaleStages;
	translatedIn?: readonly Locale[];
}

/**
 * The equivalent pages of a page in every language it is indexed in, `x-default` included, or
 * nothing: a page offers alternates only when it is itself one of an indexable pair, so a page
 * that is not indexed never advertises, or is advertised by, another language.
 */
export function languageAlternates({
	origin,
	path,
	locale,
	stages,
	translatedIn
}: AlternatesRequest): LanguageAlternate[] {
	const offered = indexableLocales(stages, translatedIn);
	if (origin === null || offered.length < 2 || !offered.includes(locale)) {
		return [];
	}

	return [
		...offered.map((offeredLocale) => ({
			hrefLang: offeredLocale,
			href: localizedUrl(origin, path, offeredLocale)
		})),
		{ hrefLang: 'x-default' as const, href: localizedUrl(origin, path, DEFAULT_LOCALE) }
	];
}
