import { expect, test, type APIRequestContext } from '@playwright/test';
import { LANGUAGES_OFF_WEB_PORT, WEB_PORT } from '../support/ports';
import { fixture, resetStub, stubRequests } from './support';
import { ENGLISH_GRANT, GONE_GRANT, SPANISH_DRAFT, SPANISH_GRANT } from '../stub-api/previews.mjs';

const SLUG = fixture<{ slug: string }>('mountain-complete.json').slug;
// Spanish released as hidden or public (the main server, see SSR_LOCALE_STAGE) and off (a
// deployment that never configured it).
const MAIN_STAGE = process.env.SSR_LOCALE_STAGE === 'public' ? 'public' : 'hidden';
const MAIN = `http://127.0.0.1:${WEB_PORT}`;
const OFF = `http://127.0.0.1:${LANGUAGES_OFF_WEB_PORT}`;
const SPANISH_PAGE = `/es/mountains/${SLUG}`;

const grant = (token: string, slug = SLUG, locale?: string) => ({ token, slug, locale });

interface Cookie {
	name: string;
	value: string;
	path: string;
}

// The cookies of Next's Preview Mode are Secure, which Playwright's request jar does not send over
// plain HTTP, so the session is kept here and attached the way a browser would: by RFC 6265 path
// matching. That keeps the cookie's path part of what these tests prove.
async function startSession(
	request: APIRequestContext,
	origin: string,
	data: object
): Promise<Cookie[]> {
	const response = await request.post(`${origin}/api/preview`, { data });
	expect(response.status()).toBe(204);
	expect(response.headers()['cache-control']).toBe('no-store');

	return response
		.headersArray()
		.filter(({ name }) => name.toLowerCase() === 'set-cookie')
		.map(({ value }) => {
			const [pair = '', ...attributes] = value.split(';').map((part) => part.trim());
			const path = attributes.find((attribute) => /^path=/i.test(attribute))?.slice(5) ?? '/';
			const separator = pair.indexOf('=');

			return { name: pair.slice(0, separator), value: pair.slice(separator + 1), path };
		});
}

function pathMatches(cookiePath: string, requestPath: string): boolean {
	return (
		requestPath === cookiePath ||
		(requestPath.startsWith(cookiePath) &&
			(cookiePath.endsWith('/') || requestPath[cookiePath.length] === '/'))
	);
}

function cookieHeaderFor(session: Cookie[], url: string): Record<string, string> {
	const { pathname } = new URL(url);
	const sent = session.filter((cookie) => pathMatches(cookie.path, pathname));

	return sent.length === 0 ? {} : { Cookie: sent.map((c) => `${c.name}=${c.value}`).join('; ') };
}

async function get(
	request: APIRequestContext,
	url: string,
	{ session = [], headers = {} }: { session?: Cookie[]; headers?: Record<string, string> } = {}
) {
	const response = await request.get(url, {
		maxRedirects: 0,
		headers: { ...cookieHeaderFor(session, url), ...headers }
	});

	return { response, html: await response.text() };
}

const langOf = (html: string) => /<html[^>]*\slang="([^"]*)"/.exec(html)?.[1];
const robotsMetaOf = (html: string) =>
	[...html.matchAll(/<meta[^>]*name="robots"[^>]*>/g)].map(
		(match) => /content="([^"]*)"/.exec(match[0])?.[1]
	);
const languageLinksOf = (html: string) => [...html.matchAll(/<a[^>]*hrefLang="[^"]*"[^>]*>/g)];

// Next answers a Preview Mode request with its own, stricter value, so the directives are checked,
// not the exact string.
function expectNoStore(response: { headers(): Record<string, string> }) {
	const directives = (response.headers()['cache-control'] ?? '').split(',').map((d) => d.trim());

	expect(directives).toEqual(expect.arrayContaining(['private', 'no-store']));
	expect(directives).not.toContain('public');
	expect(directives.some((d) => d.startsWith('s-maxage'))).toBe(false);
}

function expectPrivate(response: { headers(): Record<string, string> }, html: string) {
	expectNoStore(response);
	expect(response.headers()['x-robots-tag']).toMatch(/noindex/);
	expect(robotsMetaOf(html)).toContain('noindex, nofollow');
	expect(html).not.toContain('rel="canonical"');
	expect(html).not.toContain('og:title');
	expect(languageLinksOf(html)).toEqual([]);
}

function expectNothingPrivate(html: string) {
	expect(html).not.toContain(SPANISH_DRAFT.name);
	expect(html).not.toContain(SPANISH_DRAFT.summary);
	expect(html).not.toContain('saved Spanish translation draft');
	for (const token of [ENGLISH_GRANT, SPANISH_GRANT, GONE_GRANT]) {
		expect(html).not.toContain(token);
	}
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

for (const [stage, origin] of [
	['off', OFF],
	[MAIN_STAGE, MAIN]
] as const) {
	test.describe(`a Spanish translation preview while Spanish is ${stage}`, () => {
		test('shows the saved draft, privately, in Spanish, and never in the public page', async ({
			request
		}) => {
			const session = await startSession(request, origin, grant(SPANISH_GRANT, SLUG, 'es'));

			const { response, html } = await get(request, `${origin}${SPANISH_PAGE}`, { session });

			expect(response.status()).toBe(200);
			expect(langOf(html)).toBe('es');
			expect(html).toContain(SPANISH_DRAFT.name);
			expect(html).toContain(SPANISH_DRAFT.summary);
			expect(html).toContain('saved Spanish translation draft');
			expectPrivate(response, html);
			// A private page carries no credential in any form: not in the markup, not in the props.
			expect(html).not.toContain(SPANISH_GRANT);
			expect(html).not.toMatch(/"previewData"|__next_preview_data/);
			expect(html).not.toContain('Copy link');
		});

		test('is invisible to a visitor who holds no session', async ({ request, playwright }) => {
			await startSession(request, origin, grant(SPANISH_GRANT, SLUG, 'es'));
			const visitor = await playwright.request.newContext();

			const { response, html } = await get(visitor, `${origin}${SPANISH_PAGE}`);

			expectNothingPrivate(html);
			if (stage === 'off') {
				expect(response.status()).toBe(404);
			} else {
				// A language that is served shows its public page, which has never had the draft.
				expect(response.status()).toBe(200);
				expect(langOf(html)).toBe('es');
				if (stage === 'hidden') {
					expect(robotsMetaOf(html)).toContain('noindex, nofollow');
				} else {
					expect(robotsMetaOf(html)).not.toContain('noindex, nofollow');
					expect(html).toContain('rel="canonical"');
					expect(languageLinksOf(html).length).toBeGreaterThan(0);
				}
			}
			await visitor.dispose();
		});

		test('opens nothing for an English token presented for Spanish', async ({ request }) => {
			const session = await startSession(request, origin, grant(ENGLISH_GRANT, SLUG, 'es'));

			const { response, html } = await get(request, `${origin}${SPANISH_PAGE}`, { session });

			expectNothingPrivate(html);
			if (stage === 'off') {
				expect(response.status()).toBe(404);
			}
		});

		test('opens nothing for a Spanish token presented for the English page', async ({
			request
		}) => {
			const session = await startSession(request, origin, grant(SPANISH_GRANT, SLUG));

			const { response, html } = await get(request, `${origin}/mountains/${SLUG}`, { session });

			expect(response.status()).toBe(200);
			expectNothingPrivate(html);
		});

		test('opens nothing once the API says the draft is gone', async ({ request }) => {
			const session = await startSession(request, origin, grant(GONE_GRANT, SLUG, 'es'));

			const { response, html } = await get(request, `${origin}${SPANISH_PAGE}`, { session });

			expectNothingPrivate(html);
			if (stage === 'off') {
				expect(response.status()).toBe(404);
			}
		});

		test('does not reach another mountain, another page or the English page of the same one', async ({
			request
		}) => {
			const session = await startSession(request, origin, grant(SPANISH_GRANT, SLUG, 'es'));

			for (const path of ['/es/mountains/draft-peak', '/es/atlas', '/es', '/es/about']) {
				const { response, html } = await get(request, `${origin}${path}`, { session });

				expectNothingPrivate(html);
				if (stage === 'off') {
					expect(response.status(), path).toBe(404);
				}
			}

			const english = await get(request, `${origin}/mountains/${SLUG}`, { session });
			expect(english.response.status()).toBe(200);
			expectNothingPrivate(english.html);
		});

		test('keeps the data of a client navigation out of the cookie’s reach', async ({ request }) => {
			const session = await startSession(request, origin, grant(SPANISH_GRANT, SLUG, 'es'));
			const page = await get(request, `${origin}${SPANISH_PAGE}`, { session });
			const buildId = /"buildId":"([^"]+)"/.exec(page.html)?.[1];

			const { response, html } = await get(
				request,
				`${origin}/_next/data/${buildId}/es/mountains/${SLUG}.json`,
				{ session }
			);

			expectNothingPrivate(html);
			if (stage === 'off') {
				expect(response.status()).toBe(404);
			}
		});

		test('serves the private data to a request that attaches the cookies itself', async ({
			request
		}) => {
			// A client that sends the cookies to the data address anyway is the holder of the session:
			// the API, not the address, decides what it may read.
			const session = await startSession(request, origin, grant(SPANISH_GRANT, SLUG, 'es'));
			const page = await get(request, `${origin}${SPANISH_PAGE}`, { session });
			const buildId = /"buildId":"([^"]+)"/.exec(page.html)?.[1];
			const cookie = cookieHeaderFor(session, `${origin}${SPANISH_PAGE}`);

			const { response, html } = await get(
				request,
				`${origin}/_next/data/${buildId}/es/mountains/${SLUG}.json`,
				{ headers: cookie }
			);

			expect(response.status()).toBe(200);
			expectNoStore(response);
			expect(html).toContain(SPANISH_DRAFT.name);
			expect(html).not.toContain(SPANISH_GRANT);
		});
	});
}

test.describe('the locale gate', () => {
	test('is not opened by a cookie, a header or a query that only looks like a session', async ({
		request
	}) => {
		const forged = { Cookie: '__prerender_bypass=forged; __next_preview_data=forged' };

		for (const [url, headers] of [
			[`${OFF}${SPANISH_PAGE}`, forged],
			[`${OFF}${SPANISH_PAGE}?preview=1&locale=es&__prerender_bypass=1`, {}],
			[`${OFF}${SPANISH_PAGE}`, { 'X-Preview': '1', 'X-Nextjs-Data': '1', 'X-Locale': 'es' }],
			[`${OFF}/es/atlas`, forged],
			[`${OFF}/es/mountains/today`, forged]
		] as const) {
			const { response, html } = await get(request, url, { headers });

			expect(response.status(), url).toBe(404);
			expectNothingPrivate(html);
		}

		// A made-up session never reaches the mountain API: the page refuses it before any read.
		expect(
			(await stubRequests(request)).filter((url) => url.includes('/api/v1/mountains/'))
		).toEqual([]);
	});

	test('answers a made-up session exactly as it answers none', async ({ request, playwright }) => {
		const visitor = await playwright.request.newContext();
		const made = await get(request, `${OFF}${SPANISH_PAGE}`, {
			headers: { Cookie: '__prerender_bypass=forged; __next_preview_data=forged' }
		});
		const none = await get(visitor, `${OFF}${SPANISH_PAGE}`);

		expect(made.response.status()).toBe(none.response.status());
		expect(made.response.headers()['cache-control']).toBe('no-store');
		expect(none.response.headers()['cache-control']).toBe('no-store');
		await visitor.dispose();
	});

	test('keeps the public Spanish routes closed while a session is open', async ({ request }) => {
		const session = await startSession(request, OFF, grant(SPANISH_GRANT, SLUG, 'es'));

		for (const path of ['/es', '/es/atlas', '/es/about', '/es/discoveries', '/es/preview']) {
			const { response } = await get(request, `${OFF}${path}`, { session });

			expect(response.status(), path).toBe(404);
		}
	});
});

test.describe('the English draft preview', () => {
	test('is unchanged: private, unindexed, and about the unpublished mountain', async ({
		request
	}) => {
		const session = await startSession(request, OFF, grant(ENGLISH_GRANT, 'draft-peak'));

		const { response, html } = await get(request, `${OFF}/mountains/draft-peak`, { session });

		expect(response.status()).toBe(200);
		expect(langOf(html)).toBe('en');
		expect(html).toContain('Preview of the saved draft. This mountain is not published');
		expectPrivate(response, html);
	});

	test('is not a way into Spanish', async ({ request }) => {
		const session = await startSession(request, OFF, grant(ENGLISH_GRANT, 'draft-peak'));

		const { response } = await get(request, `${OFF}/es/mountains/draft-peak`, { session });

		expect(response.status()).toBe(404);
	});
});

test.describe('opening a preview from the Studio link', () => {
	test('takes the token out of the address bar and lands on the Spanish page', async ({ page }) => {
		await page.goto(`${OFF}/preview#token=${SPANISH_GRANT}&slug=${SLUG}&locale=es`);

		await page.waitForURL(`${OFF}${SPANISH_PAGE}`);

		expect(page.url()).not.toContain(SPANISH_GRANT);
		expect(await page.evaluate(() => window.location.hash)).toBe('');
		await expect(page.locator('html')).toHaveAttribute('lang', 'es');
		await expect(page.getByRole('note')).toContainText('saved Spanish translation draft');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(SPANISH_DRAFT.name);
		expect(await page.evaluate(() => JSON.stringify(window.localStorage))).not.toContain(
			SPANISH_GRANT
		);
	});

	test('refuses a link naming a language the site does not have', async ({ page }) => {
		await page.goto(`${OFF}/preview#token=${SPANISH_GRANT}&slug=${SLUG}&locale=pt`);

		await expect(
			page.getByRole('heading', { name: 'This preview link is not valid' })
		).toBeVisible();
		expect(page.url()).toBe(`${OFF}/preview`);
	});
});
