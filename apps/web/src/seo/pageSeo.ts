import { readSiteOrigin, type SiteEnv } from '../config/siteOrigin';
import { readLocaleStages } from '../i18n/availability';
import type { Locale } from '../i18n/locales';
import { languageAlternates, localizedUrl, type LanguageAlternate } from './languageLinks';

/** What a public page tells search engines about where it lives, in its own language. */
export interface PageSeo {
	/** Absent when the site origin is not configured. */
	canonicalUrl: string | null;
	siteOrigin: string | null;
	alternates: LanguageAlternate[];
}

type SeoEnv = SiteEnv & Readonly<Record<string, string | undefined>>;

/**
 * The canonical address and language alternates of a page whose content is the same in every
 * language that serves it (its text is interface copy). The address names the page's own language,
 * and never a query: a page reached with one still has one address.
 */
export function pageSeo(path: string, locale: Locale, env: SeoEnv): PageSeo {
	const origin = readSiteOrigin(env) ?? null;

	return {
		canonicalUrl: origin === null ? null : localizedUrl(origin, path, locale),
		siteOrigin: origin,
		alternates: languageAlternates({ origin, path, locale, stages: readLocaleStages(env) })
	};
}

export const NO_SEO: PageSeo = { canonicalUrl: null, siteOrigin: null, alternates: [] };
