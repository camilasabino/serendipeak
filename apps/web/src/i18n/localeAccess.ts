import { isValidSlug } from '../api/schema';
import { isIndexable, isServed, type LocaleStages } from './availability';
import { DEFAULT_LOCALE, isLocale } from './locales';

/**
 * Pages that exist in the default language only: editorial tools, crawler files and internal
 * views. Next would otherwise serve each of them again under every language prefix.
 */
const UNLOCALIZED_PATHS = ['/preview', '/editorial', '/qa-loader', '/sitemap.xml', '/robots.txt'];

/**
 * `serve-private`: a page of a language that is off, let through to the page itself because the
 * request holds Preview Mode cookies. Only the page can tell whether they are real and whether the
 * mountain API accepts what they hold; whatever it does not accept is a 404 there.
 */
export type LocaleAccess = 'serve' | 'serve-unindexed' | 'serve-private' | 'not-found';

// The one page a preview session can be for.
function isMountainPage(pathname: string): boolean {
	const prefix = '/mountains/';

	return pathname.startsWith(prefix) && isValidSlug(pathname.slice(prefix.length));
}

function isUnlocalized(pathname: string): boolean {
	return UNLOCALIZED_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * What a request in a given language may get, from the locale Next resolved and the pathname
 * without its prefix. Requests in the default language are never touched.
 *
 * `previewSession` says only that the request carries the cookies of Next's Preview Mode, which the
 * proxy cannot verify. It never opens a public page: it lets a language that is off reach the one
 * page a preview can be for, and nothing else, so that page can decide for itself.
 */
export function localeAccess(
	locale: string | undefined,
	pathname: string,
	stages: LocaleStages,
	previewSession = false
): LocaleAccess {
	if (locale === undefined || locale === DEFAULT_LOCALE) {
		return 'serve';
	}
	if (!isLocale(locale) || isUnlocalized(pathname)) {
		return 'not-found';
	}
	if (!isServed(locale, stages)) {
		return previewSession && isMountainPage(pathname) ? 'serve-private' : 'not-found';
	}

	return isIndexable(locale, stages) ? 'serve' : 'serve-unindexed';
}
