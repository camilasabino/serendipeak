import { isIndexable, isServed, type LocaleStages } from './availability';
import { DEFAULT_LOCALE, isLocale } from './locales';

/**
 * Pages that exist in the default language only: editorial tools, crawler files and internal
 * views. Next would otherwise serve each of them again under every language prefix.
 */
const UNLOCALIZED_PATHS = ['/preview', '/editorial', '/qa-loader', '/sitemap.xml', '/robots.txt'];

export type LocaleAccess = 'serve' | 'serve-unindexed' | 'not-found';

function isUnlocalized(pathname: string): boolean {
	return UNLOCALIZED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * What a request in a given language may get, from the locale Next resolved and the pathname
 * without its prefix. Requests in the default language are never touched.
 */
export function localeAccess(
	locale: string | undefined,
	pathname: string,
	stages: LocaleStages
): LocaleAccess {
	if (locale === undefined || locale === DEFAULT_LOCALE) {
		return 'serve';
	}
	if (!isLocale(locale) || !isServed(locale, stages) || isUnlocalized(pathname)) {
		return 'not-found';
	}

	return isIndexable(locale, stages) ? 'serve' : 'serve-unindexed';
}
