import type { MountainApi } from '../api/MountainApi';
import { readSiteOrigin, type SiteEnv } from '../config/siteOrigin';
import { isIndexable, readLocaleStages } from '../i18n/availability';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../i18n/locales';
import { buildRobotsTxt } from './robots';
import { buildSitemapXml, sitemapPages, type TranslatedSlugs } from './sitemap';

export interface CrawlResponse {
	status: number;
	headers: Record<string, string>;
	body: string;
}

// Shared caches may keep a document for the window; browsers always revalidate it. With the
// index requested fresh, five minutes is also the longest a rename or deactivation stays unseen.
export const CRAWL_CACHE_CONTROL = 'public, max-age=0, s-maxage=300';

const FAILURE_HEADERS = {
	'Content-Type': 'text/plain; charset=utf-8',
	'Cache-Control': 'no-store'
};

const MISCONFIGURED: CrawlResponse = {
	status: 500,
	headers: FAILURE_HEADERS,
	body: 'The sitemap is not available.\n'
};

// Retry-After is advisory: a crawler that saw this should come back, not drop the site.
const UNAVAILABLE: CrawlResponse = {
	status: 503,
	headers: { ...FAILURE_HEADERS, 'Retry-After': '300' },
	body: 'The sitemap is temporarily unavailable.\n'
};

type CrawlEnv = SiteEnv & Readonly<Record<string, string | undefined>>;

// The mountains whose translation is published, by language: the index of a language names the
// language of each entry's text. Undefined when any index cannot be read, because a sitemap that
// silently drops a language would tell crawlers its pages are gone.
async function translatedSlugs(
	api: Pick<MountainApi, 'getMountainIndex'>,
	locales: readonly Locale[]
): Promise<TranslatedSlugs | undefined> {
	const entries: [Locale, ReadonlySet<string>][] = [];
	for (const locale of locales) {
		const result = await api.getMountainIndex({ fresh: true, locale });
		if (result.kind !== 'found') {
			return undefined;
		}

		entries.push([
			locale,
			new Set(
				result.mountains
					.filter((mountain) => mountain.contentLocale === locale)
					.map(({ slug }) => slug)
			)
		]);
	}

	return Object.fromEntries(entries);
}

export async function sitemapResponse(
	api: Pick<MountainApi, 'getMountainIndex'>,
	env: CrawlEnv
): Promise<CrawlResponse> {
	const origin = readSiteOrigin(env);
	if (origin === undefined) {
		return MISCONFIGURED;
	}

	const stages = readLocaleStages(env);
	const result = await api.getMountainIndex({ fresh: true });
	if (result.kind !== 'found') {
		return UNAVAILABLE;
	}

	// Only a public language is listed, so only its index is read.
	const translated = await translatedSlugs(
		api,
		LOCALES.filter((locale) => locale !== DEFAULT_LOCALE && isIndexable(locale, stages))
	);
	if (translated === undefined) {
		return UNAVAILABLE;
	}

	return {
		status: 200,
		headers: {
			'Content-Type': 'application/xml; charset=utf-8',
			'Cache-Control': CRAWL_CACHE_CONTROL
		},
		body: buildSitemapXml(
			origin,
			sitemapPages(
				result.mountains.map((mountain) => mountain.slug),
				stages,
				translated
			)
		)
	};
}

export function robotsResponse(env: SiteEnv): CrawlResponse {
	return {
		status: 200,
		headers: {
			'Content-Type': 'text/plain; charset=utf-8',
			'Cache-Control': CRAWL_CACHE_CONTROL
		},
		body: buildRobotsTxt(readSiteOrigin(env))
	};
}
