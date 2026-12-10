import { expect, test, type Page } from '@playwright/test';
import { fixture, resetStub } from '../ssr/support';

const ACONCAGUA = fixture<{ slug: string }>('mountain-complete.json');
const MOUNTAIN = `/mountains/${ACONCAGUA.slug}`;
const SPLIT_PAGES = ['/', MOUNTAIN, '/atlas'];
const PAGES = [...SPLIT_PAGES, '/about'];

// Headless Chromium hides scrollbars, which would conceal a shift between pages that scroll the
// window and pages that do not wherever the platform's scrollbars take room.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

const header = (page: Page) => page.getByRole('banner');
const sheet = (page: Page) => page.locator('#stage-details');
const sheetToggle = (page: Page) => page.locator('button[aria-controls="stage-details"]');

function controlPositions(page: Page) {
	return header(page).evaluate((element) =>
		[...element.querySelectorAll('a, button')]
			.map((control) => ({
				name: control.getAttribute('aria-label') ?? control.textContent,
				box: control.getBoundingClientRect()
			}))
			.filter(({ box }) => box.width > 0)
			.map(({ name, box }) => `${name} ${Math.round(box.x)},${Math.round(box.y)}`)
	);
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@nogl header alignment', () => {
	for (const [width, height] of [
		[1440, 900],
		[896, 700]
	] as const) {
		for (const [language, prefix] of [
			['English', ''],
			['Spanish', '/es']
		] as const) {
			test(`keeps ${language} controls in place across pages and sheet states at ${width}px`, async ({
				page
			}) => {
				await page.setViewportSize({ width, height });
				await page.goto(`${prefix}/about`);
				const expected = await controlPositions(page);

				for (const path of PAGES) {
					await page.goto(`${prefix}${path}`);

					expect(await controlPositions(page), path).toEqual(expected);
				}

				for (const path of SPLIT_PAGES) {
					await page.goto(`${prefix}${path}`);
					const bar = (await header(page).boundingBox())!;
					const panel = (await sheet(page).boundingBox())!;

					expect(bar.width, path).toBe(width);
					expect(panel.y, path).toBeGreaterThanOrEqual(bar.y + bar.height);

					await sheetToggle(page).click();
					await expect(sheet(page)).toBeHidden();

					expect(await controlPositions(page), `${path} collapsed`).toEqual(expected);
					expect((await header(page).boundingBox())!.width, `${path} collapsed`).toBe(width);
				}
			});
		}
	}
});
