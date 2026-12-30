import type { Page } from '@playwright/test';
import { resetStub, useScenario } from '../ssr/support';
import { list } from './support/atlasList';
import { readSummit } from './support/summit';
import {
	ACONCAGUA,
	DESKTOP,
	OLYMPUS,
	atlasLayer,
	cameraAtRest,
	cameraReading,
	expect,
	expectReadyStage,
	framesPass,
	liveViewers,
	test,
	unfoldControls
} from './support/stage';

const hide = (page: Page) => page.getByRole('button', { name: 'Hide mountain markers' });
const show = (page: Page) => page.getByRole('button', { name: 'Show mountain markers' });
const detailsToggle = (page: Page) => page.getByRole('button', { name: 'Mountain details' });
const canvas = (page: Page) => page.locator('main canvas');
const primary = (page: Page) => page.getByRole('navigation', { name: 'Primary' });
const stage = (page: Page) => page.locator('main [data-stage]');
// A continent is a button that opens its ranges, or a summary that opens its list when the index has none.
const continent = (page: Page, name: string) =>
	list(page)
		.locator('summary, button')
		.filter({ hasText: new RegExp(`^${name}`) });

const summitDrawn = async (page: Page) => (await readSummit(page))?.mark !== undefined;
const signDrawn = async (page: Page) => (await readSummit(page))?.plate !== undefined;

async function probeViewer(page: Page) {
	await page.waitForFunction(() => 'next' in window);
	await canvas(page).evaluate((element) => element.setAttribute('data-probe', 'first-viewer'));
}

async function expectSameViewer(page: Page) {
	await expect(page.locator('main canvas[data-probe="first-viewer"]')).toHaveCount(1);
	expect(await liveViewers(page)).toEqual({ canvases: 1, viewers: 1 });
}

// A few rendered frames first, so a marker still on its way out would have been caught drawing.
async function expectNoSummit(page: Page) {
	await framesPass(page, 6);
	expect(await readSummit(page)).toBeUndefined();
}

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl summit marker visibility', () => {
	test('hides and restores the summit mark and sign without moving the camera, and keeps the map working', async ({
		page
	}) => {
		await page.setViewportSize(DESKTOP);
		await page.goto(`/mountains/${ACONCAGUA.slug}`);
		await expectReadyStage(page);
		await probeViewer(page);
		await cameraAtRest(page);
		await expect.poll(() => signDrawn(page)).toBe(true);
		await expect(hide(page)).toBeVisible();
		await expect(show(page)).toHaveCount(0);

		await test.step('hiding takes the mark and the sign away, camera and viewer untouched', async () => {
			const before = await cameraReading(page);
			expect(before).toBeDefined();

			await hide(page).click();

			await expect(show(page)).toBeVisible();
			await expect(hide(page)).toHaveCount(0);
			await expect.poll(() => summitDrawn(page)).toBe(false);
			await expectNoSummit(page);
			const after = await cameraReading(page);
			expect(after?.headingDegrees).toBeCloseTo(before!.headingDegrees, 6);
			expect(after?.pitchDegrees).toBeCloseTo(before!.pitchDegrees, 6);
			expect(after?.rangeMeters).toBeCloseTo(before!.rangeMeters, 3);
			await expectSameViewer(page);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText(ACONCAGUA.name);
		});

		await test.step('the orbit turns the camera around the same summit while hidden', async () => {
			const start = await cameraReading(page);
			const orbit = stage(page).getByRole('button', { name: 'Start mountain orbit' });
			await expect(orbit).toBeEnabled({ timeout: 30_000 });

			await orbit.click();

			await expect(stage(page).getByRole('button', { name: 'Pause mountain orbit' })).toBeVisible();
			await expect
				.poll(async () =>
					Math.abs(((await cameraReading(page))?.headingDegrees ?? 0) - start!.headingDegrees)
				)
				.toBeGreaterThan(1);
			await expectNoSummit(page);
			await expect(show(page)).toBeVisible();

			await stage(page).getByRole('button', { name: 'Pause mountain orbit' }).click();
		});

		await test.step('zoom and reset keep the preference', async () => {
			await stage(page).getByRole('button', { name: 'Zoom in' }).click();
			await framesPass(page, 6);
			await expect(show(page)).toBeVisible();
			await expectNoSummit(page);

			const reset = page.getByRole('button', { name: 'Reset view' });
			await expect(reset).toBeEnabled();
			await reset.click();
			await cameraAtRest(page);
			await expect(show(page)).toBeVisible();
			await expectNoSummit(page);
		});

		await test.step('showing draws the same mark and sign again, with the camera where it was', async () => {
			const before = await cameraReading(page);

			await show(page).click();

			await expect(hide(page)).toBeVisible();
			await expect.poll(() => signDrawn(page)).toBe(true);
			const after = await cameraReading(page);
			expect(after?.headingDegrees).toBeCloseTo(before!.headingDegrees, 6);
			expect(after?.rangeMeters).toBeCloseTo(before!.rangeMeters, 3);
			await expectSameViewer(page);
		});
	});

	test('draws the mark and sign on the phone layout, hides both, and keeps the toolbar inside the stage', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`/mountains/${ACONCAGUA.slug}`);
		await expectReadyStage(page);
		await probeViewer(page);
		await expect.poll(() => summitDrawn(page)).toBe(true);
		await expect.poll(() => signDrawn(page)).toBe(true);

		await unfoldControls(page);
		await hide(page).click();
		await expect(show(page)).toBeVisible();
		await expect.poll(() => summitDrawn(page)).toBe(false);
		await expect.poll(() => signDrawn(page)).toBe(false);
		await expectSameViewer(page);

		const { buttons, bounds } = await page.evaluate(() => {
			const root = document.querySelector('main [data-stage]')!;
			const rect = (element: Element) => {
				const { x, y, width, height } = element.getBoundingClientRect();
				return { x, y, width, height };
			};
			const toolbar = [...root.querySelectorAll('button')].filter((button) =>
				['Reset view', 'Show mountain markers', 'Enter fullscreen'].includes(
					button.textContent?.trim() ?? ''
				)
			);
			return {
				buttons: toolbar.map(rect),
				bounds: rect(root.querySelector('canvas')!)
			};
		});
		expect(buttons.length).toBeGreaterThanOrEqual(2);
		for (const [index, box] of buttons.entries()) {
			expect(box.width).toBeCloseTo(44, 0);
			expect(box.height).toBeCloseTo(44, 0);
			expect(box.x + box.width).toBeLessThanOrEqual(bounds.x + bounds.width + 0.5);
			expect(box.y + box.height).toBeLessThanOrEqual(bounds.y + bounds.height + 0.5);
			for (const other of buttons.slice(0, index)) {
				const apart =
					Math.abs(box.x - other.x) >= box.width - 0.5 ||
					Math.abs(box.y - other.y) >= box.height - 0.5;
				expect(apart).toBe(true);
			}
		}

		await show(page).click();
		await expect(hide(page)).toBeVisible();
		await expect.poll(() => summitDrawn(page)).toBe(true);
		await expect.poll(() => signDrawn(page)).toBe(true);
	});

	test('keeps one preference from Today through the atlas, a mountain, Explore another and back', async ({
		page,
		request
	}) => {
		await page.setViewportSize(DESKTOP);
		await useScenario(request, 'catalog');
		await page.goto('/');
		await expectReadyStage(page);
		await probeViewer(page);
		// The day's title shades the stage's foot, where the suite's flat terrain puts the summit. Both
		// leave with the sheet.
		await detailsToggle(page).click();
		await expect.poll(() => summitDrawn(page)).toBe(true);

		await test.step('hidden on Today', async () => {
			await hide(page).click();
			await expect(show(page)).toBeVisible();
			await expect.poll(() => summitDrawn(page)).toBe(false);
			await detailsToggle(page).click();
		});

		await test.step('still hidden on the atlas, which draws no markers', async () => {
			await primary(page).getByRole('link', { name: 'Atlas' }).click();
			await expect(page).toHaveURL(/\/atlas$/);
			await expectReadyStage(page);
			await expect(show(page)).toBeVisible();
			await expect.poll(async () => (await atlasLayer(page))?.shown).toBe(false);
		});

		await test.step('still hidden on a mountain opened from the atlas list', async () => {
			await continent(page, 'Europe').click();
			await list(page)
				.getByRole('link', { name: new RegExp(OLYMPUS.name) })
				.click();
			await expect(page).toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
			await expectReadyStage(page);
			await expect(show(page)).toBeVisible();
			await expectNoSummit(page);
		});

		await test.step('still hidden after Explore another switches the mountain', async () => {
			await page.getByRole('button', { name: /^Explore another/ }).click();
			await expect(page).not.toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
			await expectReadyStage(page);
			await expect(show(page)).toBeVisible();
			await expectNoSummit(page);
		});

		await test.step('still hidden on Today again, and shown once the reader asks', async () => {
			await primary(page).getByRole('link', { name: 'Today' }).click();
			await expect(page).toHaveURL(/\/$/);
			await expectReadyStage(page);
			await expect(show(page)).toBeVisible();
			await expectNoSummit(page);

			await show(page).click();
			await detailsToggle(page).click();

			await expect(hide(page)).toBeVisible();
			await expect.poll(() => summitDrawn(page)).toBe(true);
			await expectSameViewer(page);
		});
	});
});
