import { expect, test } from '@playwright/test';
import { SITE_ORIGIN } from '../support/ports';
import { resetStub } from './support';

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

function meta(html: string, attribute: 'name' | 'property', key: string): string | undefined {
	return new RegExp(`<meta ${attribute}="${key}" content="([^"]*)"`).exec(html)?.[1];
}

test.describe('social image', () => {
	const card = `${SITE_ORIGIN}/brand/serendipeak-mountain-social-v2.png`;

	test('gives a mountain page the illustrated card as an absolute, wide image', async ({
		request
	}) => {
		const html = await (await request.get('/mountains/aconcagua')).text();

		expect(meta(html, 'property', 'og:image')).toBe(card);
		expect(meta(html, 'name', 'twitter:image')).toBe(card);
		expect(meta(html, 'name', 'twitter:card')).toBe('summary_large_image');
		expect(meta(html, 'property', 'og:image:width')).toBe('1200');
		expect(meta(html, 'property', 'og:image:height')).toBe('630');
		expect(html).toContain(`<link rel="canonical" href="${SITE_ORIGIN}/mountains/aconcagua"`);
	});

	test('keeps the square brand mark on the homepage', async ({ request }) => {
		const html = await (await request.get('/')).text();

		expect(meta(html, 'property', 'og:image')).toBe(`${SITE_ORIGIN}/brand/serendipeak-mark-v2.png`);
		expect(meta(html, 'name', 'twitter:card')).toBe('summary');
	});

	for (const [path, type] of [
		['/brand/serendipeak-mark-v2.png', 'image/png'],
		['/brand/serendipeak-mark.png', 'image/png'],
		['/brand/favicon-96x96.png', 'image/png'],
		['/brand/apple-touch-icon.png', 'image/png'],
		['/favicon.ico', 'image/x-icon'],
		['/favicon.svg', 'image/svg+xml']
	] as const) {
		test(`serves ${path} at its stable address`, async ({ request }) => {
			const response = await request.get(path, { maxRedirects: 0 });

			expect(response.status()).toBe(200);
			expect(response.headers()['content-type']).toContain(type);
		});
	}

	test('declares the icons in the server-rendered head, the adaptive SVG included', async ({
		request
	}) => {
		const html = await (await request.get('/about')).text();
		const head = html.split('</head>')[0];

		expect(head).toContain('<link rel="icon" href="/favicon.ico" sizes="32x32"/>');
		expect(head).toContain(
			'<link rel="icon" href="/brand/favicon-96x96.png" type="image/png" sizes="96x96"/>'
		);
		expect(head).toContain(
			'<link rel="icon" href="/favicon.svg" type="image/svg+xml" sizes="any"/>'
		);
		expect(head).toContain('<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png"/>');
	});

	test('keeps the internal loader view out of the index', async ({ request }) => {
		const html = await (await request.get('/qa-loader')).text();

		expect(html).toMatch(/<meta name="robots" content="noindex, nofollow"/);
	});

	test('serves the card as a PNG', async ({ request }) => {
		const response = await request.get('/brand/serendipeak-mountain-social-v2.png');
		const body = await response.body();

		expect(response.status()).toBe(200);
		expect(response.headers()['content-type']).toBe('image/png');
		expect(body.readUInt32BE(16)).toBe(1200);
		expect(body.readUInt32BE(20)).toBe(630);
		expect(body.length).toBeLessThanOrEqual(300_000);
	});
});
