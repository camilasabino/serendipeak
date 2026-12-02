import { resetStub, serveMountain, useScenario } from '../ssr/support';
import { expect, test } from './support/stage';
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
import type { Page } from '@playwright/test';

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

function expectOneColumn(buttons: Awaited<ReturnType<typeof toolbar>>) {
	for (const button of buttons) {
		expect(button.left).toBeCloseTo(buttons[0].left, 0);
		expect(button.right - button.left).toBeCloseTo(buttons[0].right - buttons[0].left, 0);
	}
}

test.describe('@webgl @lifecycle topographic toolbar layout', () => {
	for (const width of [320, 360, 390]) {
		test(`stacks every control in one column on a tall phone stage at ${width}px`, async ({
			page,
			probe
		}) => {
			await page.setViewportSize({ width, height: 800 });
			await openTopo(page, probe, MONT_BLANC);

			const buttons = await toolbar(page);
			expectOneColumn(buttons);

			const pair = [measure(page), inspect(page)];
			const [first, second] = await Promise.all(pair.map((button) => button.boundingBox()));
			expect(second!.y - (first!.y + first!.height)).toBeCloseTo(8, 0);
			expect(second!.x).toBeCloseTo(first!.x, 0);

			const frame = (await region(page).boundingBox())!;
			for (const button of buttons) {
				expect(button.bottom).toBeLessThanOrEqual(frame.y + frame.height);
			}
		});
	}

	test('flows into a second column on a short narrow stage, keeping the tools together', async ({
		page,
		probe
	}) => {
		await page.setViewportSize({ width: 320, height: 560 });
		await openTopo(page, probe, MONT_BLANC, { style: CREDITED_STYLE });

		const buttons = await toolbar(page);
		const columns = new Set(buttons.map((button) => Math.round(button.left)));
		expect(columns.size).toBeGreaterThan(1);

		const [first, second] = await Promise.all(
			[measure(page), inspect(page)].map((button) => button.boundingBox())
		);
		expect(second!.x).toBeCloseTo(first!.x, 0);

		const [credit] = await boxes(region(page).locator('.maplibregl-ctrl-attrib'), 'credit');
		for (const button of buttons) {
			expect(overlap(button, credit)).toBe(false);
		}
	});

	test('runs as a row on a short wide stage', async ({ page, probe }) => {
		await page.setViewportSize({ width: 844, height: 390 });
		await openTopo(page, probe, MONT_BLANC);

		const buttons = await toolbar(page);
		for (const button of buttons) {
			expect(button.top).toBeCloseTo(buttons[0].top, 0);
		}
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
			await tool(page).click();

			const [panel] = await boxes(card(page), 'card');
			const frame = (await region(page).boundingBox())!;
			expect(panel.left).toBeGreaterThanOrEqual(frame.x);
			expect(panel.right).toBeLessThanOrEqual(frame.x + frame.width);
			for (const button of await toolbar(page)) {
				expect(overlap(button, panel)).toBe(false);
			}
		});
	}
});

test.describe('@webgl @lifecycle fullscreen brand', () => {
	for (const [width, height] of [
		[360, 740],
		[320, 640],
		[844, 390]
	]) {
		test(`shows the lockup only while fullscreen, clear of the credit at ${width}×${height}`, async ({
			page,
			probe
		}) => {
			await page.setViewportSize({ width, height });
			await openTopo(page, probe, MONT_BLANC, { style: CREDITED_STYLE });
			await expect(brand(page)).toBeHidden();

			await region(page).getByRole('button', { name: 'Enter fullscreen' }).click();
			await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
			await expect(brand(page)).toBeVisible();

			const [lockup] = await boxes(brand(page), 'brand');
			const [credit] = await boxes(region(page).locator('.maplibregl-ctrl-attrib'), 'credit');
			expect(overlap(lockup, credit)).toBe(false);
			for (const button of await toolbar(page)) {
				expect(overlap(lockup, button)).toBe(false);
			}
			await expect(brand(page)).toHaveCSS('pointer-events', 'none');

			await region(page).getByRole('button', { name: 'Exit fullscreen' }).click();
			await expect(brand(page)).toBeHidden();
		});
	}
});
