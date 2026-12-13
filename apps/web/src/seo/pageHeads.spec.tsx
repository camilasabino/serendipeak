import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AboutPage } from '../about/AboutPage';
import { ABOUT_COPY } from '../about/aboutCopy';
import { DiscoveriesPage } from '../discoveries/DiscoveriesPage';
import { archivePage } from '../discoveries/test-support';
import { LocaleProvider } from '../i18n/LocaleContext';
import { LanguageAlternate } from './languageLinks';
import { pageSeo } from './pageSeo';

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
				alternates={[] as LanguageAlternate[]}
			/>
		);

		expect(newest).toContain('rel="canonical" href="https://serendipeak.example/es/discoveries"');
		expect(alternateTags(newest)).toHaveLength(3);
		expect(older).not.toContain('canonical');
		expect(older).not.toContain('rel="alternate"');
		expect(older).toContain('<meta name="robots" content="noindex, follow"/>');
	});
});
