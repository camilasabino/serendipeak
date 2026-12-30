import type { Page } from '@playwright/test';
import { resetStub, serveMountain, useScenario } from '../ssr/support';
import { DESKTOP, expect, test } from './support/stage';
import {
	CERRO_TORRE,
	degreesPerPixel,
	drag,
	frameOf,
	inspectionCard,
	mapCanvas,
	MATTERHORN,
	measure,
	measurementCard,
	middleOf,
	MONT_BLANC,
	openTopo,
	region,
	shownCoordinates,
	summitCenter,
	summitSettled,
	TAVEUNI,
	type Point
} from './support/topoMap';

const menu = (page: Page) => region(page).getByRole('group', { name: 'Location actions' });
const pointInfoHere = (page: Page) => menu(page).getByRole('button', { name: 'Point info here' });
const copyHere = (page: Page) => menu(page).getByRole('button', { name: 'Copy coordinates' });

const toolbarPointInfo = (page: Page) =>
	region(page).getByRole('button', { name: 'Point info', exact: true });

// The summit's marker stands at the middle of the map, so the clicks aim beside it.
const away = (middle: Point): Point => ({ x: middle.x + 120, y: middle.y + 80 });

const rightClick = (page: Page, at: Point) => page.mouse.click(at.x, at.y, { button: 'right' });

async function boxOf(locator: ReturnType<typeof menu>) {
	return (await locator.boundingBox())!;
}

test.beforeEach(async ({ request, page }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	for (const mountain of [MONT_BLANC, MATTERHORN, CERRO_TORRE, TAVEUNI]) {
		await serveMountain(request, mountain);
	}
	await page.setViewportSize(DESKTOP);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl @lifecycle topographic context menu', () => {
	test('Point info here selects the exact place under the click and leaves the camera alone', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, CERRO_TORRE);
		await summitSettled(page);
		const summit = await summitCenter(page);
		const middle = await middleOf(page);
		const perPixel = await degreesPerPixel(page, CERRO_TORRE.coordinates.latitude);
		const at = { x: middle.x + 100, y: middle.y + 60 };

		await rightClick(page, at);

		await expect(menu(page)).toBeVisible();
		const opened = await boxOf(menu(page));
		expect(Math.abs(opened.x - at.x)).toBeLessThan(2);
		expect(Math.abs(opened.y - at.y)).toBeLessThan(2);
		await expect(toolbarPointInfo(page)).toHaveAttribute('aria-pressed', 'false');
		expect(await summitCenter(page)).toEqual(summit);

		await pointInfoHere(page).click();

		await expect(menu(page)).toHaveCount(0);
		await expect(toolbarPointInfo(page)).toHaveAttribute('aria-pressed', 'true');
		await expect(inspectionCard(page)).toContainText('WGS 84');
		const shown = await shownCoordinates(page);
		expect(shown.longitude).toBeCloseTo(CERRO_TORRE.coordinates.longitude + 100 * perPixel, 2);
		expect(shown.latitude).toBeLessThan(CERRO_TORRE.coordinates.latitude);
		await expect(inspectionCard(page)).toContainText('Approx. terrain elevation');
		expect(await summitCenter(page)).toEqual(summit);
		await expect(mapCanvas(page)).toBeFocused();

		// West of the card, which stands at the top of the map.
		const placed = await boxOf(inspectionCard(page));
		const second = { x: placed.x - 20, y: middle.y - 40 };
		await rightClick(page, second);
		await pointInfoHere(page).click();
		const replaced = await shownCoordinates(page);
		expect(replaced.longitude).toBeLessThan(shown.longitude);
		expect(replaced.latitude).toBeGreaterThan(shown.latitude);
	});

	test('Copy coordinates writes the place and starts no tool', async ({ page, probe, context }) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);

		await rightClick(page, { x: middle.x + 100, y: middle.y + 60 });
		await copyHere(page).click();

		await expect(menu(page)).toHaveCount(0);
		await expect(
			region(page).getByRole('status').filter({ hasText: 'Coordinates copied' })
		).toBeVisible();
		const text = await page.evaluate(() => navigator.clipboard.readText());
		expect(text).toMatch(/^-49\.\d{5}, -73\.\d{5}$/);
		await expect(toolbarPointInfo(page)).toHaveAttribute('aria-pressed', 'false');
		await expect(inspectionCard(page)).toHaveCount(0);
		await expect(mapCanvas(page)).toBeFocused();
	});

	test('reports a refused clipboard', async ({ page, probe }) => {
		await page.addInitScript(() => {
			Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
		});
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);

		await rightClick(page, away(middle));
		await copyHere(page).click();

		await expect(
			region(page).getByRole('status').filter({ hasText: 'Could not copy coordinates' })
		).toBeVisible();
	});

	test('an active measurement survives opening the menu, copying, and dismissing it', async ({
		page,
		probe,
		context
	}) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);
		await measure(page).click();
		await page.mouse.click(middle.x - 80, middle.y);
		await page.mouse.click(middle.x + 80, middle.y);
		await expect(measurementCard(page)).toBeVisible();
		const before = await measurementCard(page).innerText();

		await rightClick(page, { x: middle.x, y: middle.y + 100 });
		await expect(menu(page)).toBeVisible();
		await expect(measurementCard(page)).toBeVisible();
		expect(await measurementCard(page).innerText()).toBe(before);

		await copyHere(page).click();
		await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
		expect(await measurementCard(page).innerText()).toBe(before);
		await expect(inspectionCard(page)).toHaveCount(0);

		await rightClick(page, { x: middle.x, y: middle.y + 100 });
		await page.mouse.click(middle.x - 150, middle.y + 120);
		await expect(menu(page)).toHaveCount(0);
		expect(await measurementCard(page).innerText()).toBe(before);
	});

	test('Point info here replaces an active measurement', async ({ page, probe }) => {
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);
		await measure(page).click();
		await page.mouse.click(middle.x - 80, middle.y);

		await rightClick(page, { x: middle.x, y: middle.y + 100 });
		await pointInfoHere(page).click();

		await expect(measurementCard(page)).toHaveCount(0);
		await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
		await expect(inspectionCard(page)).toContainText('WGS 84');
	});

	test('stays inside the stage at the right and bottom edges', async ({ page, probe }) => {
		await openTopo(page, probe, CERRO_TORRE);
		const frame = await frameOf(page);

		await rightClick(page, { x: frame.x + frame.width - 40, y: frame.y + frame.height - 90 });

		await expect(menu(page)).toBeVisible();
		const box = await boxOf(menu(page));
		expect(box.x).toBeGreaterThanOrEqual(frame.x);
		expect(box.y).toBeGreaterThanOrEqual(frame.y);
		expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width);
		expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height);
	});

	test('is keyboard operable and restores focus to the map on Escape', async ({ page, probe }) => {
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);

		await rightClick(page, away(middle));
		await expect(pointInfoHere(page)).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(copyHere(page)).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(pointInfoHere(page)).toBeFocused();

		await page.keyboard.press('Escape');
		await expect(menu(page)).toHaveCount(0);
		await expect(mapCanvas(page)).toBeFocused();

		await rightClick(page, away(middle));
		await page.keyboard.press('Enter');
		await expect(inspectionCard(page)).toContainText('WGS 84');

		await rightClick(page, away(middle));
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await expect(menu(page)).toHaveCount(0);
	});

	test('closes on a second right-click elsewhere by reopening, and on pan, zoom and fullscreen', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);

		await rightClick(page, away(middle));
		await expect(menu(page)).toBeVisible();
		await rightClick(page, { x: middle.x - 150, y: middle.y + 50 });
		await expect(menu(page)).toHaveCount(1);
		const moved = await boxOf(menu(page));
		expect(Math.abs(moved.x - (middle.x - 150))).toBeLessThan(2);

		await drag(page, away(middle), { x: middle.x + 60, y: middle.y + 80 });
		await expect(menu(page)).toHaveCount(0);

		await rightClick(page, away(middle));
		await region(page).getByRole('button', { name: 'Zoom in on the map' }).click();
		await expect(menu(page)).toHaveCount(0);
		await summitSettled(page);

		await rightClick(page, away(middle));
		await expect(menu(page)).toBeVisible();
		// Pressed through the DOM: at this size the details toggle overlaps the button's centre.
		await region(page)
			.getByRole('button', { name: 'Enter fullscreen' })
			.evaluate((button) => (button as HTMLButtonElement).click());
		await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
		await expect(menu(page)).toHaveCount(0);
	});

	test('opens nowhere but the bare map: not over controls, the credit or the summit marker', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, MONT_BLANC);
		await summitSettled(page);

		await region(page)
			.getByRole('button', { name: 'Zoom in on the map' })
			.click({ button: 'right' });
		await region(page)
			.locator('.maplibregl-ctrl-attrib')
			.click({ button: 'right', position: { x: 4, y: 4 } });
		await region(page)
			.getByRole('img', { name: /summit/ })
			.click({ button: 'right', force: true });

		await expect(menu(page)).toHaveCount(0);
	});

	test('a press that moved before it was released opens nothing', async ({ page, probe }) => {
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);

		await page.mouse.move(middle.x, middle.y);
		await page.mouse.down({ button: 'right' });
		await page.mouse.move(middle.x + 60, middle.y + 20, { steps: 6 });
		await page.mouse.up({ button: 'right' });

		await expect(menu(page)).toHaveCount(0);
	});

	test('the Mouse help mentions right-click and the Touch help does not', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, MONT_BLANC);

		await region(page).getByRole('button', { name: 'How to navigate' }).click();
		const dialog = page.getByRole('dialog', { name: 'How to navigate' });
		await expect(dialog).toContainText('Right-click');
		await expect(dialog).toContainText('Point info here, or copy the coordinates');
		await dialog.getByRole('tab', { name: 'Touch' }).click();
		await expect(dialog.getByRole('tabpanel')).not.toContainText('Right-click');
	});
});

test.describe('@webgl @lifecycle topographic context menu on touch screens', () => {
	test.use({ hasTouch: true, isMobile: true });

	test('a long press and a tap open no menu', async ({ page, probe }) => {
		test.setTimeout(150_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await openTopo(page, probe, CERRO_TORRE, { stageReady: false });
		const frame = await frameOf(page);
		const at = { x: frame.x + frame.width * 0.5, y: frame.y + frame.height * 0.6 };
		const cdp = await page.context().newCDPSession(page);
		const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: Point) =>
			cdp.send('Input.dispatchTouchEvent', {
				type,
				touchPoints: point ? [{ ...point, id: 0 }] : []
			});

		// The map's own long press fires after 500 ms of a held finger; holding past it is the gesture.
		await touch('touchStart', at);
		await page.waitForTimeout(800);
		await touch('touchEnd');
		await expect(menu(page)).toHaveCount(0);

		await page.touchscreen.tap(at.x, at.y);
		await expect(menu(page)).toHaveCount(0);
		await cdp.detach();
	});
});
