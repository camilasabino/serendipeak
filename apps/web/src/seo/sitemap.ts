import { mountainHref } from '../explore/navigate';
import type { LocaleStages } from '../i18n/availability';
import type { Locale } from '../i18n/locales';
import { DEFAULT_LOCALE } from '../i18n/locales';
import { indexableLocales, localizedUrl } from './languageLinks';

const SITEMAP_NAMESPACE = 'http://www.sitemaps.org/schemas/sitemap/0.9';
const XHTML_NAMESPACE = 'http://www.w3.org/1999/xhtml';

// The public pages that exist independently of the catalog.
export const STATIC_SITEMAP_PATHS = ['/', '/atlas', '/discoveries', '/about'] as const;

export function escapeXml(value: string): string {
	return value
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;')
		.replace(/'/g, '&apos;');
}

/** A page of the sitemap: its path, and every language it is indexed in. */
export interface SitemapPage {
	path: string;
	locales: readonly Locale[];
}

/** The slugs of the mountains with a published translation, by language other than the default. */
export type TranslatedSlugs = Readonly<Partial<Record<Locale, ReadonlySet<string>>>>;

/**
 * The pages a crawler should index: the static pages, then one page per slug. Slugs are sorted by
 * code unit rather than by locale so the order never depends on the server's ICU data, and
 * repeated slugs collapse to one entry. A page lists a language only when that language is public
 * and, for a mountain, only while the mountain has a published translation in it.
 */
export function sitemapPages(
	slugs: readonly string[],
	stages: LocaleStages,
	translated: TranslatedSlugs = {}
): SitemapPage[] {
	const unique = [...new Set(slugs)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
	const mountains = unique.map((slug) => ({
		path: mountainHref(slug),
		locales: indexableLocales(
			stages,
			(Object.keys(translated) as Locale[]).filter((locale) => translated[locale]?.has(slug))
		)
	}));

	return [
		...STATIC_SITEMAP_PATHS.map((path) => ({ path, locales: indexableLocales(stages) })),
		...mountains
	];
}

function alternateLinks(origin: string, { path, locales }: SitemapPage): string[] {
	if (locales.length < 2) {
		return [];
	}

	const link = (hreflang: string, locale: Locale) =>
		`<xhtml:link rel="alternate" hreflang="${hreflang}" href="${escapeXml(localizedUrl(origin, path, locale))}"/>`;

	return [...locales.map((locale) => link(locale, locale)), link('x-default', DEFAULT_LOCALE)];
}

// No lastmod, priority or changefreq: the index carries no trustworthy modification time, and a
// made-up one teaches crawlers to ignore the field. A page with a pair lists each of its addresses
// with the whole set of alternates, which is how the protocol asks for them; without a second
// language the document is the plain one, with no extra namespace.
export function buildSitemapXml(origin: string, pages: readonly SitemapPage[]): string {
	const paired = pages.some(({ locales }) => locales.length > 1);
	const entries = pages.flatMap((page) =>
		page.locales.map((locale) => {
			const loc = `<loc>${escapeXml(localizedUrl(origin, page.path, locale))}</loc>`;

			return `  <url>${[loc, ...alternateLinks(origin, page)].join('')}</url>`;
		})
	);

	return [
		'<?xml version="1.0" encoding="UTF-8"?>',
		`<urlset xmlns="${SITEMAP_NAMESPACE}"${paired ? ` xmlns:xhtml="${XHTML_NAMESPACE}"` : ''}>`,
		...entries,
		'</urlset>',
		''
	].join('\n');
}
