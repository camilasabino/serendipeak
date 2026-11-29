import { expect, test } from '@playwright/test';
import { SITE_ORIGIN } from '../support/ports';
import { headingsOf, resetStub, stubRequests, titleOf, useScenario } from './support';

const ARCHIVE_REQUEST = /^\/api\/v1\/discoveries/;

function datesOf(html: string): string[] {
	return [...html.matchAll(/<time[^>]*dateTime="([^"]+)"/gi)].map((match) => match[1] ?? '');
}

function monthHeadingsOf(html: string): string[] {
	return [...html.matchAll(/<h2[^>]*id="month-[^"]*"[^>]*>([^<]*)<\/h2>/g)].map(
		(match) => match[1] ?? ''
	);
}

function olderHref(html: string): string | null {
	const anchor = /<a\s[^>]*rel="next"[^>]*>/.exec(html)?.[0];

	return anchor ? (/href="([^"]*)"/.exec(anchor)?.[1]?.replace(/&amp;/g, '&') ?? null) : null;
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('past discoveries page', () => {
	test('is served on the server with its title, canonical and one h1', async ({ request }) => {
		const response = await request.get('/discoveries');
		const html = await response.text();

		expect(response.status()).toBe(200);
		expect(titleOf(html)).toBe('Past discoveries · SerendiPeak');
		expect(headingsOf(html)).toEqual(['Past discoveries']);
		expect(html).toContain('Revisit the mountains featured on SerendiPeak, one day at a time.');
		expect(html.match(/<link[^>]*rel="canonical"[^>]*href="([^"]*)"/)?.[1]).toBe(
			`${SITE_ORIGIN}/discoveries`
		);
		expect(html).not.toMatch(/name="robots"/);
		expect(response.headers()['cache-control']).toBe('public, max-age=0, s-maxage=300');
		expect(html).not.toContain('data-stage');
	});

	test('lists the latest 30 days by month with crawlable mountain links', async ({ request }) => {
		const html = await (await request.get('/discoveries')).text();

		expect(datesOf(html)).toHaveLength(30);
		expect(datesOf(html)[0]).toBe('2026-11-28');
		expect(monthHeadingsOf(html)).toEqual(['November 2026', 'October 2026']);
		expect(html).toMatch(/<a[^>]*href="\/mountains\/aconcagua"/);
		expect(html).toContain('No longer listed');
		expect(await stubRequests(request)).toEqual(['/api/v1/discoveries']);
	});

	test('pages back by cursor without repeating or skipping a day', async ({ request }) => {
		const first = await (await request.get('/discoveries')).text();
		const href = olderHref(first);
		expect(href).toBe('/discoveries?before=2026-10-27');

		const response = await request.get(href!);
		const second = await response.text();

		expect(response.status()).toBe(200);
		expect(datesOf(second)).toHaveLength(10);
		expect(datesOf(second)[0]! < datesOf(first).at(-1)!).toBe(true);
		expect(new Set([...datesOf(first), ...datesOf(second)]).size).toBe(40);
		expect(monthHeadingsOf(second)).toEqual(['October 2026']);
		expect(second).toMatch(/<meta name="robots" content="noindex, follow"/);
		expect(second).not.toMatch(/rel="canonical"/);
		expect(olderHref(second)).toBeNull();
		expect(second).toMatch(/<a[^>]*href="\/discoveries"[^>]*>.*Latest discoveries<\/a>/);
	});

	test('answers an unreadable cursor with the not found page', async ({ request }) => {
		const response = await request.get('/discoveries?before=yesterday');

		expect(response.status()).toBe(404);
		expect((await stubRequests(request)).filter((path) => ARCHIVE_REQUEST.test(path))).toEqual([]);
	});

	test('says so when nothing has been recorded yet', async ({ request }) => {
		await useScenario(request, 'no-discoveries');
		const html = await (await request.get('/discoveries')).text();

		expect(html).toContain('No past discoveries yet');
		expect(html).toMatch(/<a[^>]*href="\/"[^>]*>See today&#x27;s mountain<\/a>/);
	});

	for (const [scenario, status] of [
		['server-error', 502],
		['malformed', 502],
		['unreachable', 503]
	] as const) {
		test(`shows an uncached failure inside the archive when the API is ${scenario}`, async ({
			request
		}) => {
			await useScenario(request, scenario);
			const response = await request.get('/discoveries');
			const html = await response.text();

			expect(response.status()).toBe(status);
			expect(response.headers()['cache-control']).toBe('no-store');
			expect(headingsOf(html)).toEqual(['Past discoveries']);
			expect(html).toContain('role="alert"');
			expect(html).toContain('Try again');
		});
	}

	test('browser back and forward move between pages', async ({ page }) => {
		await page.goto('/discoveries');
		await page.getByRole('link', { name: 'Older discoveries' }).click();
		await expect(page).toHaveURL(/\/discoveries\?before=2026-10-27$/);
		await expect(page.locator('time').first()).toHaveAttribute('datetime', '2026-10-26');

		await page.goBack();
		await expect(page).toHaveURL(/\/discoveries$/);
		await expect(page.locator('time').first()).toHaveAttribute('datetime', '2026-11-28');

		await page.goForward();
		await expect(page.locator('time').first()).toHaveAttribute('datetime', '2026-10-26');
	});
});

test.describe('past discoveries layout', () => {
	for (const width of [320, 390, 1280]) {
		test(`fits ${width} px without scrolling sideways, with comfortable targets`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height: 800 });
			await page.goto('/discoveries');

			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(overflow).toBeLessThanOrEqual(0);

			const entry = await page.locator('main a[href^="/mountains/"]').first().boundingBox();
			expect(entry!.height).toBeGreaterThanOrEqual(44);
			expect(entry!.x).toBeGreaterThanOrEqual(0);
		});
	}

	test('shows a focus ring on a mountain reached with the keyboard', async ({ page }) => {
		await page.goto('/discoveries');
		const target = page.locator('main a[href^="/mountains/"]').first();

		for (let presses = 0; presses < 30; presses += 1) {
			await page.keyboard.press('Tab');
			if (await target.evaluate((element) => element === document.activeElement)) {
				break;
			}
		}

		await expect(target).toBeFocused();
		expect(await target.evaluate((element) => getComputedStyle(element).outlineStyle)).toBe(
			'solid'
		);
	});
});

test.describe('the way into the archive', () => {
	test('Today closes with a link to past discoveries, without loading the archive', async ({
		request
	}) => {
		const html = await (await request.get('/')).text();

		expect(html).toMatch(/<a[^>]*href="\/discoveries"[^>]*>Past discoveries/);
		expect((await stubRequests(request)).filter((path) => ARCHIVE_REQUEST.test(path))).toEqual([]);
	});

	test('a mountain permalink and the atlas do not link to it', async ({ request }) => {
		for (const path of ['/mountains/aconcagua', '/atlas']) {
			const html = await (await request.get(path)).text();

			expect(html).not.toContain('href="/discoveries"');
		}
	});
});
