import { expect, test, type Page } from '@playwright/test';
import { fixture, resetStub } from '../ssr/support';

const ACONCAGUA = fixture<{ slug: string; name: string }>('mountain-complete.json');
const PATH = `/mountains/${ACONCAGUA.slug}`;

const stage = (page: Page) => page.locator('[data-stage]');
const heading = (page: Page) => page.getByRole('heading', { level: 1, name: ACONCAGUA.name });
const photo = (page: Page) => page.getByRole('main').getByRole('figure').first();
const share = (page: Page) => page.getByRole('group', { name: 'Share' });
const explore = (page: Page) => page.getByRole('button', { name: /^Explore another/ });

async function box(locator: ReturnType<Page['locator']>) {
	const found = await locator.boundingBox();
	expect(found).not.toBeNull();
	return found!;
}

/** The name's block ends where the screen does, and the photograph starts after it. */
async function expectFirstScreen(page: Page, height: number) {
	const [banner, stageBox, name, place, photoBox] = await Promise.all([
		box(page.getByRole('banner')),
		box(stage(page)),
		box(page.getByRole('heading', { level: 1 })),
		box(page.getByRole('heading', { level: 1 }).locator('xpath=following-sibling::p[last()]')),
		box(photo(page))
	]);
	expect(stageBox.y).toBeCloseTo(banner.y + banner.height, 0);
	expect(stageBox.height).toBeGreaterThanOrEqual(192);
	expect(name.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height);
	expect(place.y + place.height).toBeLessThanOrEqual(height);
	expect(photoBox.y).toBeGreaterThanOrEqual(height);
	expect(photoBox.y - height).toBeLessThan(48);
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@nogl mountain page layout', () => {
	for (const [width, height] of [
		[390, 844],
		[375, 667],
		[320, 640],
		[412, 915],
		[320, 568],
		[768, 1024],
		[844, 390]
	] as const) {
		test(`reads stage, name, Explore at ${width}×${height}`, async ({ page }) => {
			await page.setViewportSize({ width, height });
			await page.goto(PATH);

			const [name, stageBox, shareBox, exploreBox] = await Promise.all([
				box(heading(page)),
				box(stage(page)),
				box(share(page)),
				box(explore(page))
			]);
			const header = await box(page.getByRole('banner'));
			expect(stageBox.y).toBeCloseTo(header.y + header.height, 0);
			expect(name.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height);
			expect(stageBox.width).toBe(width);
			expect(shareBox.y).toBeGreaterThanOrEqual(stageBox.y + stageBox.height);
			expect(exploreBox.y).toBeGreaterThan(shareBox.y + shareBox.height);
			expect(
				await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
			).toBeLessThanOrEqual(0);
			await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		});
	}

	for (const path of ['/', PATH]) {
		for (const [width, height] of [
			[390, 844],
			[393, 663],
			[375, 553],
			[320, 454],
			[768, 1024],
			[844, 390],
			[740, 330]
		] as const) {
			test(`fills the first screen with header, stage and name on ${path} at ${width}×${height}`, async ({
				page
			}) => {
				await page.setViewportSize({ width, height });
				await page.goto(path);

				await expectFirstScreen(page, height);
			});
		}
	}

	test('gives a longer name its lines from the stage, not from under the fold', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(PATH);
		const before = await box(stage(page));

		await page
			.getByRole('heading', { level: 1 })
			.evaluate((name) => (name.textContent = 'Klyuchevskaya Sopka Klyuchevskaya'));

		expect((await box(stage(page))).height).toBeLessThan(before.height);
		await expectFirstScreen(page, 844);
	});

	test('runs the stage under the sheet, with the name inside the sheet, on desktop', async ({
		page
	}) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(PATH);

		const [name, sheet, stageBox] = await Promise.all([
			box(heading(page)),
			box(page.locator('#stage-details')),
			box(stage(page))
		]);

		expect(stageBox.width).toBe(1440);
		expect(sheet.x).toBeGreaterThan(1440 / 2);
		expect(name.x).toBeGreaterThanOrEqual(sheet.x);
		expect(stageBox.height).toBeGreaterThan(600);
	});
});
