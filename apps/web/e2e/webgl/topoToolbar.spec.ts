import { resetStub, serveMountain, useScenario } from '../ssr/support';
import { expect, test, unfoldControls } from './support/stage';
import {
	boxes,
	CREDITED_STYLE,
	inspect,
	inspectionCard,
	measure,
	measurementCard,
	MONT_BLANC,
	openTopo,
	overlap,
	region
} from './support/topoMap';
import type { Locator, Page } from '@playwright/test';

type Box = Awaited<ReturnType<typeof boxes>>[number];

test.beforeEach(async ({ request }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	await serveMountain(request, MONT_BLANC);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

const toolbarButtons = (page: Page) =>
	region(page)
		.getByRole('button', { name: 'Return to the summit' })
		.locator('xpath=ancestor::div[@data-stage-obstacle][1]')
		.getByRole('button');
const brand = (page: Page) => page.locator('[data-stage-brand]');

async function toolbar(page: Page) {
	return boxes(toolbarButtons(page), 'button');
}

function firstBox(found: Box[], name: string): Box {
	const [box] = found;
	if (!box) throw new Error(`Expected at least one visible ${name} box`);
	return box;
}

async function visibleBox(locator: Locator, name: string): Promise<Box> {
	return firstBox(await boxes(locator, name), name);
}

async function frameBox(locator: Locator, name: string) {
	const box = await locator.boundingBox();
	if (!box) throw new Error(`Expected ${name} to have a bounding box`);
	return box;
}

const moreControls = (page: Page) => region(page).getByRole('button', { name: 'More controls' });

test.describe('@webgl @lifecycle topographic toolbar layout', () => {
	for (const [width, height] of [
		[390, 844],
		[393, 663],
		[320, 568],
		[320, 454],
		[844, 390]
	] as const) {
		test(`folds the secondary controls and holds every one inside the stage at ${width}×${height}`, async ({
			page,
			probe
		}) => {
			await page.setViewportSize({ width, height });
			await openTopo(page, probe, MONT_BLANC, { style: CREDITED_STYLE });
			expect(await toolbar(page)).toHaveLength(2);

			await unfoldControls(page);

			const frame = await frameBox(region(page), 'stage');
			const buttons = await toolbar(page);
			expect(buttons.length).toBeGreaterThanOrEqual(6);
			const zoom = await boxes(
				region(page).getByRole('group', { name: 'Map zoom' }).getByRole('button'),
				'zoom'
			);
			const corners = await boxes(region(page).locator('.maplibregl-ctrl'), 'corner');
			const modes = await boxes(page.getByRole('group', { name: 'Stage view' }), 'modes');
			for (const [index, button] of buttons.entries()) {
				expect(button.right - button.left).toBeGreaterThanOrEqual(43.5);
				expect(button.bottom - button.top).toBeGreaterThanOrEqual(43.5);
				expect(button.right).toBeLessThanOrEqual(frame.x + frame.width);
				expect(button.bottom).toBeLessThanOrEqual(frame.y + frame.height);
				for (const other of [...buttons.slice(index + 1), ...zoom, ...corners, ...modes]) {
					expect(overlap(button, other)).toBe(false);
				}
			}
		});
	}

	test('keeps every control in one column on a tablet', async ({ page, probe }) => {
		await page.setViewportSize({ width: 768, height: 1024 });
		await openTopo(page, probe, MONT_BLANC);

		await expect(moreControls(page)).toHaveCount(0);
		const buttons = await toolbar(page);
		const reference = firstBox(buttons, 'toolbar button');
		expect(buttons.length).toBeGreaterThanOrEqual(5);
		for (const button of buttons) {
			expect(button.left).toBeCloseTo(reference.left, 0);
		}
	});

	test('folds again with Escape, a press on the map or a tool, and never loses focus', async ({
		page,
		probe
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await openTopo(page, probe, MONT_BLANC);
		const more = moreControls(page);
		const help = page.getByRole('dialog', { name: 'How to navigate' });

		await more.focus();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Tab');
		await expect(region(page).getByRole('button', { name: 'How to navigate' })).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(help).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(help).toBeHidden();
		await expect(measure(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(measure(page)).toBeHidden();
		await expect(more).toBeFocused();

		await unfoldControls(page);
		const frame = await frameBox(region(page), 'stage');
		await page.mouse.click(frame.x + frame.width * 0.7, frame.y + frame.height * 0.7);
		await expect(measure(page)).toBeHidden();

		await unfoldControls(page);
		await measure(page).click();
		await expect(measurementCard(page)).toBeVisible();
		await expect(measure(page)).toBeHidden();
		await measurementCard(page).getByRole('button', { name: 'Done' }).click();
		await expect(more).toBeFocused();
	});

	for (const [name, card, tool] of [
		['measurement', measurementCard, measure],
		['coordinates', inspectionCard, inspect]
	] as const) {
		test(`keeps the ${name} card inside the stage and clear of the toolbar at 320px`, async ({
			page,
			probe
		}) => {
			await page.setViewportSize({ width: 320, height: 800 });
			await openTopo(page, probe, MONT_BLANC);
			await unfoldControls(page);
			await tool(page).click();

			const panel = await visibleBox(card(page), 'card');
			const frame = await frameBox(region(page), 'stage');
			expect(panel.left).toBeGreaterThanOrEqual(frame.x);
			expect(panel.right).toBeLessThanOrEqual(frame.x + frame.width);
			for (const button of await toolbar(page)) {
				expect(overlap(button, panel)).toBe(false);
			}
		});
	}
});

test.describe('@webgl @lifecycle fullscreen brand', () => {
	const viewports: ReadonlyArray<readonly [number, number]> = [
		[360, 740],
		[320, 640],
		[844, 390]
	];
	for (const [width, height] of viewports) {
		test(`shows the lockup only while fullscreen, clear of the credit at ${width}×${height}`, async ({
			page,
			probe
		}) => {
			await page.setViewportSize({ width, height });
			await openTopo(page, probe, MONT_BLANC, { style: CREDITED_STYLE });
			await expect(brand(page)).toBeHidden();

			await unfoldControls(page);
			await region(page).getByRole('button', { name: 'Enter fullscreen' }).click();
			await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
			await expect(brand(page)).toBeVisible();

			const lockup = await visibleBox(brand(page), 'brand');
			const credit = await visibleBox(region(page).locator('.maplibregl-ctrl-attrib'), 'credit');
			expect(overlap(lockup, credit)).toBe(false);
			for (const button of await toolbar(page)) {
				expect(overlap(lockup, button)).toBe(false);
			}
			await expect(brand(page)).toHaveCSS('pointer-events', 'none');

			await unfoldControls(page);
			await region(page).getByRole('button', { name: 'Exit fullscreen' }).click();
			await expect(brand(page)).toBeHidden();
		});
	}
});
