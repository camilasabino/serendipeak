import { expect, test, type APIRequestContext } from '@playwright/test';
import { LANGUAGES_OFF_WEB_PORT, SITE_ORIGIN } from '../support/ports';
import { fixture, resetStub, serveFormerSlug } from './support';

const ACONCAGUA = fixture<{ slug: string }>('mountain-complete.json');
const LANGUAGES_OFF = `http://127.0.0.1:${LANGUAGES_OFF_WEB_PORT}`;
const PAGES = ['/', '/atlas', '/about', '/discoveries', `/mountains/${ACONCAGUA.slug}`];

const langOf = (html: string) => /<html[^>]*\slang="([^"]*)"/.exec(html)?.[1];
const robotsMetaOf = (html: string) =>
	[...html.matchAll(/<meta[^>]*name="robots"[^>]*>/g)].map(
		(match) => /content="([^"]*)"/.exec(match[0])?.[1]
	);
const canonicalOf = (html: string) =>
	/<link[^>]*rel="canonical"[^>]*href="([^"]*)"/.exec(html)?.[1];
const languageLinksOf = (html: string) =>
	[...html.matchAll(/<a[^>]*hrefLang="([^"]*)"[^>]*>/g)].map((match) => ({
		lang: match[1],
		href: /href="([^"]*)"/.exec(match[0])?.[1]
	}));

async function get(request: APIRequestContext, url: string) {
	const response = await request.get(url, { maxRedirects: 0 });

	return { response, html: await response.text() };
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('Spanish while off', () => {
	// The prefix matches whatever its case, as Next resolves it.
	for (const url of [...PAGES.map((path) => (path === '/' ? '/es' : `/es${path}`)), '/ES/atlas']) {
		test(`answers ${url} with the English not-found page`, async ({ request }) => {
			const { response, html } = await get(request, `${LANGUAGES_OFF}${url}`);

			expect(response.status()).toBe(404);
			expect(response.headers()['cache-control']).toBe('no-store');
			expect(langOf(html)).toBe('en');
		});
	}

	test('withholds the data a client navigation would fetch', async ({ request }) => {
		const html = await (await request.get(`${LANGUAGES_OFF}/atlas`)).text();
		const buildId = /"buildId":"([^"]+)"/.exec(html)?.[1];

		const response = await request.get(`${LANGUAGES_OFF}/_next/data/${buildId}/es/atlas.json`);

		expect(response.status()).toBe(404);
	});

	test('leaves the English pages without a language selector or noindex', async ({ request }) => {
		const { response, html } = await get(request, `${LANGUAGES_OFF}/atlas`);

		expect(response.status()).toBe(200);
		expect(langOf(html)).toBe('en');
		expect(response.headers()['x-robots-tag']).toBeUndefined();
		expect(languageLinksOf(html)).toEqual([]);
	});
});

test.describe('Spanish while hidden', () => {
	for (const path of PAGES) {
		const url = path === '/' ? '/es' : `/es${path}`;

		test(`serves ${url} in Spanish, unindexed, with the way back to English`, async ({
			request
		}) => {
			const { response, html } = await get(request, url);

			expect(response.status()).toBe(200);
			expect(langOf(html)).toBe('es');
			expect(response.headers()['x-robots-tag']).toMatch(/noindex/);
			expect(robotsMetaOf(html)).toContain('noindex, nofollow');
			expect(html).not.toMatch(/rel="alternate"[^>]*hrefLang/i);
			expect(languageLinksOf(html)).toEqual([
				{ lang: 'en', href: path },
				{ lang: 'es', href: url }
			]);
		});
	}

	for (const [url, texts] of [
		['/es', ['Descubrir y explorar montañas', 'Mañana, otra montaña.']],
		[`/es/mountains/${ACONCAGUA.slug}`, ['Explorar otra montaña', 'Coordenadas']],
		['/es/atlas', ['Atlas de montañas', 'Todos los continentes']],
		['/es/about', ['Donde se encuentran dos pasiones.', 'Explorar el atlas']],
		['/es/discoveries', ['Descubrimientos anteriores', 'Montaña del día']]
	] as const) {
		test(`writes ${url} and its shell in Spanish`, async ({ request }) => {
			const { html } = await get(request, url);

			for (const text of [...texts, 'Un mundo de montañas por explorar.', 'Creado por']) {
				expect(html).toContain(text);
			}
		});
	}

	test('keeps the English page indexable, canonical and free of any link to Spanish', async ({
		request
	}) => {
		const { response, html } = await get(request, '/atlas');

		expect(langOf(html)).toBe('en');
		expect(response.headers()['x-robots-tag']).toBeUndefined();
		expect(robotsMetaOf(html)).toEqual([]);
		expect(canonicalOf(html)).toBe(`${SITE_ORIGIN}/atlas`);
		expect(languageLinksOf(html)).toEqual([]);
		expect(html).not.toContain('/es/');
	});

	test('names the English address as canonical for a page reached through /en', async ({
		request
	}) => {
		const { response, html } = await get(request, '/en/atlas');

		expect(response.status()).toBe(200);
		expect(canonicalOf(html)).toBe(`${SITE_ORIGIN}/atlas`);
	});

	test('offers the way back to English on a Spanish page that does not exist', async ({
		request
	}) => {
		const { response, html } = await get(request, '/es/no-such-page');

		expect(response.status()).toBe(404);
		expect(langOf(html)).toBe('es');
		expect(robotsMetaOf(html)).toContain('noindex, nofollow');
		// One not-found page answers every missing address, so its markup links to the English one;
		// the browser points the links at the visited address once the router is ready.
		expect(languageLinksOf(html)).toEqual([
			{ lang: 'en', href: '/404' },
			{ lang: 'es', href: '/es/404' }
		]);
	});

	test('serves the data of a client navigation in Spanish, unindexed', async ({ request }) => {
		const html = await (await request.get('/atlas')).text();
		const buildId = /"buildId":"([^"]+)"/.exec(html)?.[1];

		const response = await request.get(`/_next/data/${buildId}/es/atlas.json`);

		expect(response.status()).toBe(200);
		expect(response.headers()['x-robots-tag']).toMatch(/noindex/);
		expect((await response.json()).pageProps.languages).toEqual({
			choices: ['en', 'es'],
			indexable: false
		});
	});

	test('keeps the query in the language links', async ({ request }) => {
		const { html } = await get(request, '/es/atlas?view=topo');

		expect(languageLinksOf(html).map(({ href }) => href)).toEqual([
			'/atlas?view=topo',
			'/es/atlas?view=topo'
		]);
	});

	for (const path of [
		'/preview',
		'/editorial/camera',
		'/sitemap.xml',
		'/robots.txt',
		'/qa-loader'
	]) {
		test(`does not serve ${path} in Spanish`, async ({ request }) => {
			expect((await get(request, `/es${path}`)).response.status()).toBe(404);
		});
	}

	test('leaves the sitemap without Spanish addresses', async ({ request }) => {
		expect(await (await request.get('/sitemap.xml')).text()).not.toContain('/es');
	});

	test('keeps a former mountain address in the language it was requested in', async ({
		request
	}) => {
		await serveFormerSlug(request, { formerSlug: 'cerro-aconcagua', slug: ACONCAGUA.slug });

		const spanish = await get(request, '/es/mountains/cerro-aconcagua');
		const english = await get(request, '/mountains/cerro-aconcagua');

		expect(spanish.response.status()).toBe(308);
		expect(spanish.response.headers()['location']).toBe(`/es/mountains/${ACONCAGUA.slug}`);
		expect(english.response.headers()['location']).toBe(`/mountains/${ACONCAGUA.slug}`);
	});

	test('keeps a legacy atlas selection in the language it was requested in', async ({
		request
	}) => {
		const { response } = await get(request, `/es/atlas?mountain=${ACONCAGUA.slug}`);

		expect(response.status()).toBe(307);
		expect(response.headers()['location']).toBe(`/es/mountains/${ACONCAGUA.slug}`);
	});
});
