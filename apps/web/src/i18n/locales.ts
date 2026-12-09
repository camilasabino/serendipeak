/** The languages the site is built for; Next's i18n routing is configured from this list. */
export const LOCALES = ['en', 'es'] as const;

export type Locale = (typeof LOCALES)[number];

/** Served without a path prefix, and the language every editorial text is written in first. */
export const DEFAULT_LOCALE: Locale = 'en';

/** Each language named in itself, so a reader finds their own whatever the page's language. */
export const LANGUAGE_NAMES: Readonly<Record<Locale, string>> = {
	en: 'English',
	es: 'Español'
};

export const LANGUAGE_ABBREVIATIONS: Readonly<Record<Locale, string>> = {
	en: 'EN',
	es: 'ES'
};

export function isLocale(value: unknown): value is Locale {
	return typeof value === 'string' && (LOCALES as readonly string[]).includes(value);
}

/** The router's or the request's locale as a supported one; anything else is the default. */
export function localeOf(value: unknown): Locale {
	return isLocale(value) ? value : DEFAULT_LOCALE;
}
