import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AboutPage } from '../about/AboutPage';
import { AtlasPageView } from '../atlas/AtlasPageView';
import { ATLAS_COPY } from '../atlas/atlasCopy';
import { ABOUT_COPY } from '../about/aboutCopy';
import { DiscoveriesPage } from '../discoveries/DiscoveriesPage';
import { DISCOVERIES_COPY } from '../discoveries/discoveriesCopy';
import { archivePage } from '../discoveries/test-support';
import { LocaleProvider } from '../i18n/LocaleContext';
import { METADATA_COPY } from '../mountain-page/metadataCopy';
import { BRAND_IMAGE_PATH } from '../mountain-page/socialMetadata';
import { LanguageAlternate } from './languageLinks';
import { pageSeo, type PageSeo } from './pageSeo';

vi.mock('../atlas/AtlasPanel', () => ({ AtlasPanel: () => null }));

vi.mock('next/head', () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>
}));

const ENV = { SITE_ORIGIN: 'https://serendipeak.example', LOCALE_STAGE_ES: 'public' };
const inSpanish = (node: ReactNode) =>
	renderToStaticMarkup(<LocaleProvider value="es">{node}</LocaleProvider>);
const alternateTags = (html: string) =>
	[...html.matchAll(/<link rel="alternate" hrefLang="([^"]*)" href="([^"]*)"\/>/g)].map(
		(match): [string, string] => [match[1]!, match[2]!]
	);

describe('the head of a page whose text is interface copy', () => {
	it('names the Spanish About page canonical, with its English equivalent, in Spanish', () => {
		const html = inSpanish(<AboutPage {...pageSeo('/about', 'es', ENV)} />);

		expect(html).toContain('<link rel="canonical" href="https://serendipeak.example/es/about"/>');
		expect(alternateTags(html)).toEqual([
			['en', 'https://serendipeak.example/about'],
			['es', 'https://serendipeak.example/es/about'],
			['x-default', 'https://serendipeak.example/about']
		]);
		expect(html).toContain(`<title>${ABOUT_COPY.es.title}</title>`);
		expect(html).toContain(`<meta name="description" content="${ABOUT_COPY.es.description}"/>`);
	});

	it('names the English About page canonical and the same alternates, once Spanish is public', () => {
		const html = renderToStaticMarkup(<AboutPage {...pageSeo('/about', 'en', ENV)} />);

		expect(html).toContain('<link rel="canonical" href="https://serendipeak.example/about"/>');
		expect(alternateTags(html)).toHaveLength(3);
	});

	it('writes no alternate while Spanish is off, as before', () => {
		const html = renderToStaticMarkup(
			<AboutPage {...pageSeo('/about', 'en', { SITE_ORIGIN: ENV.SITE_ORIGIN })} />
		);

		expect(html).toContain('<link rel="canonical" href="https://serendipeak.example/about"/>');
		expect(html).not.toContain('rel="alternate"');
	});

	it('pairs the newest page of the archive, and leaves older pages out of the pair', () => {
		const newest = inSpanish(
			<DiscoveriesPage
				archive={{ kind: 'page', page: archivePage([]), before: null }}
				{...pageSeo('/discoveries', 'es', ENV)}
			/>
		);
		const older = inSpanish(
			<DiscoveriesPage
				archive={{ kind: 'page', page: archivePage([]), before: '2026-12-02' }}
				canonicalUrl={null}
				siteOrigin={null}
				alternates={[] as LanguageAlternate[]}
			/>
		);

		expect(newest).toContain('rel="canonical" href="https://serendipeak.example/es/discoveries"');
		expect(alternateTags(newest)).toHaveLength(3);
		expect(older).not.toContain('canonical');
		expect(older).not.toContain('rel="alternate"');
		expect(older).toContain('<meta name="robots" content="noindex, follow"/>');
		expect(older).not.toContain('og:');
		expect(older).not.toContain('twitter:');
	});

	const pages = [
		{
			path: '/about',
			title: { en: ABOUT_COPY.en.title, es: ABOUT_COPY.es.title },
			description: { en: ABOUT_COPY.en.description, es: ABOUT_COPY.es.description },
			render: (seo: PageSeo) => <AboutPage {...seo} />
		},
		{
			path: '/atlas',
			title: { en: ATLAS_COPY.en.title, es: ATLAS_COPY.es.title },
			description: { en: ATLAS_COPY.en.description, es: ATLAS_COPY.es.description },
			render: (seo: PageSeo) => <AtlasPageView model={{ kind: 'atlas', mountains: [] }} {...seo} />
		},
		{
			path: '/discoveries',
			title: { en: DISCOVERIES_COPY.en.heading, es: DISCOVERIES_COPY.es.heading },
			description: { en: DISCOVERIES_COPY.en.description, es: DISCOVERIES_COPY.es.description },
			render: (seo: PageSeo) => (
				<DiscoveriesPage archive={{ kind: 'page', page: archivePage([]), before: null }} {...seo} />
			)
		}
	];
	const variants = [
		{ locale: 'en', prefix: '', ogLocale: 'en_US', alternateLocale: 'es_LA' },
		{ locale: 'es', prefix: '/es', ogLocale: 'es_LA', alternateLocale: 'en_US' }
	] as const;

	describe.each(pages)('$path', ({ path, title, description, render }) => {
		it.each(variants)(
			'previews itself in $locale with its own copy and the brand mark',
			({ locale, prefix, ogLocale, alternateLocale }) => {
				const html = renderToStaticMarkup(
					<LocaleProvider value={locale}>{render(pageSeo(path, locale, ENV))}</LocaleProvider>
				);
				const url = `${ENV.SITE_ORIGIN}${prefix}${path}`;
				const image = `${ENV.SITE_ORIGIN}${BRAND_IMAGE_PATH}`;
				const escaped = (value: string) => value.replaceAll('&', '&amp;');

				for (const tag of [
					`<meta name="description" content="${escaped(description[locale])}"/>`,
					`<link rel="canonical" href="${url}"/>`,
					'<meta property="og:site_name" content="SerendiPeak"/>',
					`<meta property="og:locale" content="${ogLocale}"/>`,
					`<meta property="og:locale:alternate" content="${alternateLocale}"/>`,
					`<meta property="og:title" content="${escaped(title[locale])}"/>`,
					`<meta property="og:description" content="${escaped(description[locale])}"/>`,
					`<meta property="og:url" content="${url}"/>`,
					`<meta property="og:image" content="${image}"/>`,
					`<meta property="og:image:alt" content="${METADATA_COPY[locale].brandImageAlt}"/>`,
					'<meta name="twitter:card" content="summary"/>',
					`<meta name="twitter:image" content="${image}"/>`
				]) {
					expect(html).toContain(tag);
				}
				expect(html.match(/name="description"/g)).toHaveLength(1);
				expect(html.match(/rel="canonical"/g)).toHaveLength(1);
			}
		);
	});
});
