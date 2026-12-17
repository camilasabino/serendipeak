import { expect, test, type APIRequestContext } from '@playwright/test';
import { LANGUAGES_PUBLIC_WEB_PORT, SITE_ORIGIN } from '../support/ports';
import { resetStub, stubRequests, useScenario } from './support';

// Spanish as a launched language: the only server where search engines may see it.
const PUBLIC = `http://127.0.0.1:${LANGUAGES_PUBLIC_WEB_PORT}`;
const TRANSLATED = 'aconcagua';
const UNTRANSLATED = 'mount-vinson';
const STATIC_PATHS = ['/', '/atlas', '/about', '/discoveries'];

const attribute = (tag: string, name: string) =>
	new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1]?.replaceAll('&amp;', '&');
const tagsOf = (html: string, pattern: RegExp) => html.match(pattern) ?? [];
const canonicalOf = (html: string) =>
	tagsOf(html, /<link[^>]*rel="canonical"[^>]*>/g).map((tag) => attribute(tag, 'href'));
const alternatesOf = (html: string) =>
	tagsOf(html, /<link[^>]*rel="alternate"[^>]*>/g).map((tag) => [
		attribute(tag, 'hrefLang'),
		attribute(tag, 'href')
	]);
const robotsOf = (html: string) =>
	tagsOf(html, /<meta[^>]*name="robots"[^>]*>/g).map((tag) => attribute(tag, 'content'));
const metaOf = (html: string, key: string) =>
	attribute(
		tagsOf(html, new RegExp(`<meta[^>]*(?:property|name)="${key}"[^>]*>`))[0] ?? '',
		'content'
	);
const langOf = (html: string) => /<html[^>]*\slang="([^"]*)"/.exec(html)?.[1];
const urlOf = (path: string, spanish: boolean) =>
	`${SITE_ORIGIN}${spanish ? (path === '/' ? '/es' : `/es${path}`) : path}`;

async function get(request: APIRequestContext, path: string, spanish = false) {
	const response = await request.get(
		`${PUBLIC}${spanish ? (path === '/' ? '/es' : `/es${path}`) : path}`,
		{ maxRedirects: 0 }
	);

	return { response, html: await response.text() };
}

function locs(xml: string): string[] {
	return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]!);
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
	await useScenario(request, 'localized');
});

test.describe('Spanish while public', () => {
	for (const path of [...STATIC_PATHS, `/mountains/${TRANSLATED}`]) {
		for (const spanish of [false, true]) {
			test(`serves ${urlOf(path, spanish)} indexable, self-canonical and paired`, async ({
				request
			}) => {
				const { response, html } = await get(request, path, spanish);

				expect(response.status()).toBe(200);
				expect(langOf(html)).toBe(spanish ? 'es' : 'en');
				expect(response.headers()['x-robots-tag']).toBeUndefined();
				expect(robotsOf(html)).toEqual([]);
				expect(canonicalOf(html)).toEqual([urlOf(path, spanish)]);
				expect(alternatesOf(html)).toEqual([
					['en', urlOf(path, false)],
					['es', urlOf(path, true)],
					['x-default', urlOf(path, false)]
				]);
			});
		}
	}

	test('has every pair reciprocal: each page lists the other, and itself', async ({ request }) => {
		for (const path of [...STATIC_PATHS, `/mountains/${TRANSLATED}`]) {
			const english = alternatesOf((await get(request, path)).html);
			const spanish = alternatesOf((await get(request, path, true)).html);

			expect(spanish).toEqual(english);
			expect(english.map(([, href]) => href)).toContain(urlOf(path, false));
			expect(english.map(([, href]) => href)).toContain(urlOf(path, true));
		}
	});

	test('keeps the query out of the canonical and the alternates', async ({ request }) => {
		const { html } = await get(request, '/atlas?view=topo&region=andes', true);

		expect(canonicalOf(html)).toEqual([`${SITE_ORIGIN}/es/atlas`]);
		expect(alternatesOf(html).every(([, href]) => !href?.includes('?'))).toBe(true);
	});

	test('names the Spanish address in the Open Graph metadata of a translated mountain', async ({
		request
	}) => {
		const { html } = await get(request, `/mountains/${TRANSLATED}`, true);

		expect(metaOf(html, 'og:url')).toBe(`${SITE_ORIGIN}/es/mountains/${TRANSLATED}`);
		expect(metaOf(html, 'og:locale')).toBe('es_LA');
		expect(metaOf(html, 'og:locale:alternate')).toBe('en_US');
		expect(metaOf(html, 'og:title')).toMatch(/^Aconcagua \(/);
		expect(metaOf(html, 'og:description')).toBe(
			'Un resumen de prueba en español sobre el Aconcagua.'
		);
		expect(metaOf(html, 'description')).toBe(metaOf(html, 'og:description'));
	});

	test('names the English address and language in the English metadata', async ({ request }) => {
		const { html } = await get(request, `/mountains/${TRANSLATED}`);

		expect(metaOf(html, 'og:url')).toBe(`${SITE_ORIGIN}/mountains/${TRANSLATED}`);
		expect(metaOf(html, 'og:locale')).toBe('en_US');
		expect(metaOf(html, 'og:locale:alternate')).toBe('es_LA');
	});

	test('declares the site once, on the root home page', async ({ request }) => {
		const scripts = async (spanish: boolean) => {
			const { html } = await get(request, '/', spanish);

			return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/g)].map(
				(match) => JSON.parse(match[1]!) as unknown
			);
		};

		expect(await scripts(false)).toEqual([
			{
				'@context': 'https://schema.org',
				'@type': 'WebSite',
				name: 'SerendiPeak',
				url: `${SITE_ORIGIN}/`
			}
		]);
		expect(await scripts(true)).toEqual([]);
	});

	for (const path of ['/about', '/atlas', '/discoveries']) {
		for (const spanish of [false, true]) {
			test(`previews ${urlOf(path, spanish)} with the brand mark`, async ({ request }) => {
				const { html } = await get(request, path, spanish);

				expect(metaOf(html, 'og:url')).toBe(urlOf(path, spanish));
				expect(metaOf(html, 'og:locale')).toBe(spanish ? 'es_LA' : 'en_US');
				expect(metaOf(html, 'og:image')).toBe(`${SITE_ORIGIN}/brand/serendipeak-mark-v2.png`);
				expect(metaOf(html, 'twitter:card')).toBe('summary');
			});
		}
	}

	test('offers Spanish in the language selector of an English page', async ({ request }) => {
		const { html } = await get(request, '/about');

		expect(
			tagsOf(html, /<a[^>]*hrefLang="[^"]*"[^>]*>/g).map((tag) => attribute(tag, 'href'))
		).toEqual(['/about', '/es/about']);
	});

	test('keeps a mountain with no Spanish translation out of the index and out of the pair', async ({
		request
	}) => {
		const spanish = await get(request, `/mountains/${UNTRANSLATED}`, true);
		const english = await get(request, `/mountains/${UNTRANSLATED}`);

		expect(spanish.response.status()).toBe(200);
		expect(spanish.response.headers()['x-robots-tag']).toBe('noindex');
		expect(robotsOf(spanish.html)).toEqual(['noindex, nofollow']);
		expect(alternatesOf(spanish.html)).toEqual([]);
		expect(canonicalOf(spanish.html)).toEqual([`${SITE_ORIGIN}/es/mountains/${UNTRANSLATED}`]);
		expect(english.response.headers()['x-robots-tag']).toBeUndefined();
		expect(robotsOf(english.html)).toEqual([]);
		expect(alternatesOf(english.html)).toEqual([]);
		expect(canonicalOf(english.html)).toEqual([`${SITE_ORIGIN}/mountains/${UNTRANSLATED}`]);
	});

	test('answers an unknown Spanish mountain with a 404', async ({ request }) => {
		const { response } = await get(request, '/mountains/no-such-peak', true);

		expect(response.status()).toBe(404);
	});

	test('answers a missing page with a 404 that is not indexable, in either language', async ({
		request
	}) => {
		for (const spanish of [false, true]) {
			const { response, html } = await get(request, '/no-such-page', spanish);

			expect(response.status()).toBe(404);
			expect(robotsOf(html)).toContain('noindex, nofollow');
			expect(canonicalOf(html)).toEqual([]);
			expect(alternatesOf(html)).toEqual([]);
			expect(langOf(html)).toBe(spanish ? 'es' : 'en');
		}
	});

	test('does not serve the private and crawler paths in Spanish', async ({ request }) => {
		for (const path of ['/preview', '/editorial/camera', '/sitemap.xml', '/robots.txt']) {
			expect((await get(request, path, true)).response.status()).toBe(404);
		}
	});
});

test.describe('sitemap.xml while Spanish is public', () => {
	test('lists each public pair with reciprocal alternates, and translated mountains only', async ({
		request
	}) => {
		const response = await request.get(`${PUBLIC}/sitemap.xml`);
		const xml = await response.text();
		const urls = locs(xml);

		expect(response.status()).toBe(200);
		expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
		for (const path of STATIC_PATHS) {
			expect(urls).toContain(urlOf(path, false));
			expect(urls).toContain(urlOf(path, true));
		}
		expect(urls).toContain(urlOf(`/mountains/${TRANSLATED}`, true));
		expect(urls).toContain(urlOf(`/mountains/${UNTRANSLATED}`, false));
		expect(urls).not.toContain(urlOf(`/mountains/${UNTRANSLATED}`, true));
		expect(new Set(urls).size).toBe(urls.length);
		expect(urls.every((url) => url.startsWith(`${SITE_ORIGIN}/`))).toBe(true);
		expect(urls.some((url) => /preview|editorial|\/api\/|404|500/.test(url))).toBe(false);
		expect(xml).toContain(
			`<xhtml:link rel="alternate" hreflang="es" href="${urlOf(`/mountains/${TRANSLATED}`, true)}"/>`
		);
	});

	test('reads each public language’s index once per request, fresh', async ({ request }) => {
		await request.get(`${PUBLIC}/sitemap.xml`);

		expect(await stubRequests(request)).toEqual([
			'/api/v1/mountains',
			'/api/v1/mountains?locale=es'
		]);
	});

	test('lists no Spanish mountain before any translation is published', async ({ request }) => {
		await useScenario(request, 'ok');

		const urls = locs(await (await request.get(`${PUBLIC}/sitemap.xml`)).text());

		expect(urls.filter((url) => url.includes('/es/mountains/'))).toEqual([]);
		expect(urls).toContain(urlOf('/about', true));
	});

	test('answers 503 rather than a sitemap that silently drops Spanish', async ({ request }) => {
		await useScenario(request, 'server-error');

		const response = await request.get(`${PUBLIC}/sitemap.xml`);

		expect(response.status()).toBe(503);
		expect(response.headers()['cache-control']).toBe('no-store');
	});
});

test.describe('robots.txt while Spanish is public', () => {
	test('does not keep crawlers from the Spanish pages', async ({ request }) => {
		const text = await (await request.get(`${PUBLIC}/robots.txt`)).text();

		expect(text).toMatch(/^Allow: \/$/m);
		expect(text).not.toMatch(/^Disallow: \/es/m);
		expect(text).toContain(`Sitemap: ${SITE_ORIGIN}/sitemap.xml`);
	});
});
