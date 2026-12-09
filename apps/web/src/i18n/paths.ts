import { DEFAULT_LOCALE, LOCALES, type Locale } from './locales';

const PREFIXED_LOCALES = LOCALES.filter((locale) => locale !== DEFAULT_LOCALE);

// Next matches a locale segment case-insensitively and ends it at a slash, query or fragment.
const LOCALE_PREFIX = new RegExp(`^/(${PREFIXED_LOCALES.join('|')})(?=$|[/?#])`, 'i');

/**
 * The address of a site path in a language. `next/link` and the router add the prefix by
 * themselves; this is for what they do not build: server-side redirects and absolute URLs.
 */
export function localizedPath(path: string, locale: Locale): string {
	if (locale === DEFAULT_LOCALE) {
		return path;
	}

	return path === '/' || /^\/[?#]/.test(path) ? `/${locale}${path.slice(1)}` : `/${locale}${path}`;
}

/**
 * A router event URL with its language prefix removed. Next announces route changes with the
 * prefix of the destination's language, while the routes the app builds and compares never carry
 * one.
 */
export function unlocalizedPath(url: string): string {
	const stripped = url.replace(LOCALE_PREFIX, '');

	return stripped === url ? url : stripped.startsWith('/') ? stripped : `/${stripped}`;
}
