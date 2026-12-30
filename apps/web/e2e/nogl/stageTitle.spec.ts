import { expect, test, type Page } from '@playwright/test';
import { fixture, resetStub } from '../ssr/support';

const MOUNTAIN = fixture<{ slug: string }>('mountain-complete.json');

const title = (page: Page) => page.locator('[data-stage-title]');
const sheetToggle = (page: Page) => page.locator('button[aria-controls="stage-details"]');

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('the title of the day @nogl', () => {
	test('leaves with the details sheet and comes back with it', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/');
		await expect(title(page)).not.toHaveAttribute('data-away');

		await sheetToggle(page).click();
		await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'false');
		await expect(title(page)).toHaveAttribute('data-away');

		await sheetToggle(page).click();
		await expect(sheetToggle(page)).toHaveAttribute('aria-expanded', 'true');
		await expect(title(page)).not.toHaveAttribute('data-away');
	});

	test('leaves the stage where the name opens the page under it', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/');
		await expect(title(page)).toBeVisible();

		for (const [width, height] of [
			[390, 844],
			[768, 1024],
			[844, 390]
		] as const) {
			await page.setViewportSize({ width, height });
			await expect(title(page)).toHaveCount(0);
			const heading = await page.getByRole('heading', { level: 1 }).boundingBox();
			expect(heading!.height).toBeGreaterThan(20);
		}
	});

	test('gives way to the heading in the sheet while the map is up', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/');
		const masthead = page.getByRole('heading', { level: 1 }).locator('..');
		const mastheadHeight = async () => (await masthead.boundingBox())!.height;
		await expect(title(page)).toBeVisible();
		expect(await mastheadHeight()).toBeLessThan(2);

		await page.getByRole('button', { name: 'Topo map' }).click();
		await expect(title(page)).toHaveCount(0);
		await expect.poll(mastheadHeight).toBeGreaterThan(20);

		await page.getByRole('button', { name: '3D terrain' }).click();
		await expect(title(page)).toBeVisible();
		await expect.poll(mastheadHeight).toBeLessThan(2);
	});

	test('is a drawing of the heading, which the document keeps, and of the day alone', async ({
		page
	}) => {
		await page.goto('/');
		await expect(title(page)).toHaveAttribute('aria-hidden', 'true');
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);

		await page.goto(`/mountains/${MOUNTAIN.slug}`);
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
		await expect(title(page)).toHaveCount(0);
	});
});
