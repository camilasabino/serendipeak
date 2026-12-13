import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { DailyMountain, Mountain } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import { LocaleProvider } from '../i18n/LocaleContext';
import type { LanguageAlternate } from '../seo/languageLinks';
import { MountainPageView } from './MountainPageView';

vi.mock('next/head', () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>
}));
vi.mock('./MountainView', () => ({
	MountainView: ({ nearby }: { nearby?: readonly unknown[] }) => (
		<p data-nearby={nearby === undefined ? 'none' : nearby.length} />
	)
}));
vi.mock('./ErrorView', () => ({ ErrorView: () => null }));

const mountain = contractFixture('mountain-complete.json') as Mountain;
const daily = contractFixture('daily-mountain.json') as DailyMountain;
const ORIGIN = 'https://serendipeak.example';

describe('MountainPageView head', () => {
	it('server-renders the canonical and the preview tags of a public mountain', () => {
		const html = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'mountain', mountain }} siteOrigin={ORIGIN} />
		);

		expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/mountains/${mountain.slug}"/>`);
		expect(html).toContain('property="og:title"');
		expect(html).toContain('name="twitter:card"');
		expect(html).not.toContain('noindex');
	});

	it('keeps a draft preview noindex and free of canonical and social tags', () => {
		const html = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'mountain', mountain, preview: true }} siteOrigin={ORIGIN} />
		);

		expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
		expect(html).not.toContain('canonical');
		expect(html).not.toContain('og:');
		expect(html).not.toContain('name="description"');
	});

	it('keeps a translation preview noindex, uncanonical and without alternates or social tags', () => {
		const translated: Mountain = {
			...mountain,
			contentLocale: 'es',
			translationPreview: { locale: 'es', inEnglish: [], needingReview: [], withoutEnglish: [] }
		};

		const html = renderToStaticMarkup(
			<MountainPageView
				model={{ kind: 'mountain', mountain: translated, preview: true }}
				siteOrigin={ORIGIN}
			/>
		);

		expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
		expect(html).toContain('Preview (Spanish)');
		expect(html).not.toContain('canonical');
		expect(html).not.toContain('alternate');
		expect(html).not.toContain('hreflang');
		expect(html).not.toContain('og:');
		expect(html).not.toContain('name="description"');
		expect(html).not.toContain(ORIGIN);
	});

	it('publishes no canonical or social tags for a failed load', () => {
		const html = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'error', reason: 'not-found' }} siteOrigin={ORIGIN} />
		);

		expect(html).toContain('<title>');
		expect(html).not.toContain('canonical');
		expect(html).not.toContain('og:');
	});

	it('canonicalizes the daily page to the homepage', () => {
		const html = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'daily', daily }} siteOrigin={ORIGIN} />
		);

		expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/"/>`);
		expect(html).not.toContain(`/mountains/${daily.mountain.slug}`);
	});

	it('gives the daily page a stable title and one WebSite JSON-LD from the configured origin', () => {
		const html = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'daily', daily }} siteOrigin={ORIGIN} />
		);

		expect(html).toContain('<title>SerendiPeak — Discover &amp; Explore Mountains</title>');
		expect(html).toContain('<meta property="og:title" content="SerendiPeak"/>');
		expect(html).toContain(`"@type":"WebSite","name":"SerendiPeak","url":"${ORIGIN}/"`);
		expect(html.match(/application\/ld\+json/g)).toHaveLength(1);
	});

	it('publishes no structured data on mountain pages or without an origin', () => {
		const mountain = renderToStaticMarkup(
			<MountainPageView
				model={{ kind: 'mountain', mountain: daily.mountain }}
				siteOrigin={ORIGIN}
			/>
		);
		const noOrigin = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'daily', daily }} siteOrigin={null} />
		);

		expect(mountain).not.toContain('ld+json');
		expect(noOrigin).not.toContain('ld+json');
	});

	it('hands the neighbours it was given to the page of a permalink and of the day', () => {
		const nearby = [
			{
				slug: 'a',
				name: 'A',
				place: 'Chile',
				elevationMeters: 1000,
				coordinates: { latitude: -33, longitude: -70 },
				distanceKm: 10
			}
		];
		const permalink = renderToStaticMarkup(
			<MountainPageView
				model={{ kind: 'mountain', mountain }}
				siteOrigin={ORIGIN}
				nearby={nearby}
			/>
		);
		const today = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'daily', daily }} siteOrigin={ORIGIN} nearby={nearby} />
		);

		expect(permalink).toContain('data-nearby="1"');
		expect(today).toContain('data-nearby="1"');
	});

	it('passes none on when the page had none', () => {
		const plain = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'mountain', mountain }} siteOrigin={ORIGIN} />
		);

		expect(plain).toContain('data-nearby="none"');
	});
});

describe('MountainPageView in Spanish', () => {
	const translated: Mountain = { ...mountain, contentLocale: 'es' };
	const alternates: LanguageAlternate[] = [
		{ hrefLang: 'en', href: `${ORIGIN}/mountains/${mountain.slug}` },
		{ hrefLang: 'es', href: `${ORIGIN}/es/mountains/${mountain.slug}` },
		{ hrefLang: 'x-default', href: `${ORIGIN}/mountains/${mountain.slug}` }
	];
	const spanish = (node: ReactNode) =>
		renderToStaticMarkup(<LocaleProvider value="es">{node}</LocaleProvider>);

	it('is its own canonical, reciprocal with the English page, and indexable', () => {
		const html = spanish(
			<MountainPageView
				model={{ kind: 'mountain', mountain: translated }}
				siteOrigin={ORIGIN}
				alternates={alternates}
			/>
		);

		expect(html).toContain(
			`<link rel="canonical" href="${ORIGIN}/es/mountains/${mountain.slug}"/>`
		);
		for (const { hrefLang, href } of alternates) {
			expect(html).toContain(`<link rel="alternate" hrefLang="${hrefLang}" href="${href}"/>`);
		}
		expect(html).toContain('property="og:locale" content="es_LA"');
		expect(html).toContain('property="og:locale:alternate" content="en_US"');
		expect(html).not.toContain('name="robots"');
	});

	it('is canonical for itself and advertises nothing in the English text it falls back to', () => {
		const html = spanish(
			<MountainPageView
				model={{ kind: 'mountain', mountain: { ...mountain, contentLocale: 'en' } }}
				siteOrigin={ORIGIN}
			/>
		);

		expect(html).toContain(`rel="canonical" href="${ORIGIN}/es/mountains/${mountain.slug}"`);
		expect(html).not.toContain('rel="alternate"');
	});

	it('is indexable in English even though the mountain has no translation', () => {
		const html = renderToStaticMarkup(
			<MountainPageView model={{ kind: 'mountain', mountain }} siteOrigin={ORIGIN} />
		);

		expect(html).not.toContain('name="robots"');
	});

	it('writes the Spanish home page address, language and structured data for the daily page', () => {
		const html = spanish(<MountainPageView model={{ kind: 'daily', daily }} siteOrigin={ORIGIN} />);

		expect(html).toContain(`<link rel="canonical" href="${ORIGIN}/es"/>`);
		expect(html).toContain('"url":"https://serendipeak.example/es"');
		expect(html).toContain('"inLanguage":"es"');
	});

	it('keeps a failed load out of the index, in either language', () => {
		const failed = (
			<MountainPageView model={{ kind: 'error', reason: 'not-found' }} siteOrigin={ORIGIN} />
		);

		for (const html of [renderToStaticMarkup(failed), spanish(failed)]) {
			expect(html).toContain('<meta name="robots" content="noindex, nofollow"/>');
			expect(html).not.toContain('canonical');
			expect(html).not.toContain('alternate');
		}
	});
});
