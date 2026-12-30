import type { Page } from '@playwright/test';
import { resetStub, useScenario } from '../ssr/support';
import {
	ACONCAGUA,
	DESKTOP,
	OLYMPUS,
	cameraAtRest,
	expect,
	expectCanonicalPose,
	expectReadyStage,
	framesPass,
	globePosition,
	liveViewers,
	test,
	unfoldControls
} from './support/stage';
import { MAPTERHORN_TILES } from './support/mapterhornTile';
import { FLAT_STYLE, STYLE_URL, type Point } from './support/topoMap';

const stage = (page: Page) => page.locator('[data-stage]');
const canvas = (page: Page) => page.locator('main .cesium-viewer canvas');
const toggle = (page: Page) => stage(page).getByRole('button', { name: 'Point info', exact: true });
const card = (page: Page) => stage(page).getByRole('group', { name: 'Point info' });
const menu = (page: Page) => stage(page).getByRole('group', { name: 'Location actions' });
const pointInfoHere = (page: Page) => menu(page).getByRole('button', { name: 'Point info here' });
const copyHere = (page: Page) => menu(page).getByRole('button', { name: 'Copy coordinates' });
const elevationCredit = (page: Page) =>
	page.locator('main .cesium-widget-credits').getByRole('link', { name: '© Mapterhorn' });
const compass = (page: Page) => page.getByText(/^Compass\. Looking/).locator('..');

interface MarkReading {
	latitude: number;
	longitude: number;
	window?: Point;
}

const mark = (page: Page) =>
	page.evaluate(
		() =>
			(
				window as Window & { __serendipeakGroundMark?: () => MarkReading | undefined }
			).__serendipeakGroundMark?.() ?? null
	) as Promise<MarkReading | null>;

async function frameOf(page: Page) {
	return (await canvas(page).boundingBox())!;
}

/** A page point at fractions of the part of the canvas no floating sheet covers, in whole pixels. */
async function at(page: Page, fx: number, fy: number): Promise<Point> {
	const box = await frameOf(page);
	const sheet = await page.locator('#stage-details').boundingBox();
	const covered = sheet && sheet.y < box.y + box.height ? box.x + box.width - sheet.x : 0;
	const free = covered < box.width ? box.width - covered : box.width;

	return { x: Math.round(box.x + free * fx), y: Math.round(box.y + box.height * fy) };
}

/** Waits until the mark is drawn within 2 px of a page point: the pick and the anchor agree. */
async function expectMarkAt(page: Page, point: Point) {
	await expect
		.poll(async () => {
			const box = await frameOf(page);
			const drawn = (await mark(page))?.window;

			return drawn
				? Math.hypot(box.x + drawn.x - point.x, box.y + drawn.y - point.y)
				: Number.POSITIVE_INFINITY;
		})
		.toBeLessThan(2);
}

async function shown(page: Page) {
	const [latitude, longitude] = (await card(page).locator('dd').allTextContents()).map(
		(text) => (/[SW]$/.test(text) ? -1 : 1) * Number.parseFloat(text)
	);

	return { latitude: latitude!, longitude: longitude! };
}

const rightClick = (page: Page, point: Point) =>
	page.mouse.click(point.x, point.y, { button: 'right' });

async function dragFrom(
	page: Page,
	from: Point,
	by: Point,
	button: 'left' | 'right' = 'left',
	back = false
) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down({ button });
	await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
	if (back) {
		await page.mouse.move(from.x, from.y, { steps: 8 });
	}
	await page.mouse.up({ button });
}

async function openMountain(page: Page, slug = ACONCAGUA.slug) {
	await page.goto(`/mountains/${slug}`);
	await expectReadyStage(page);
	await cameraAtRest(page);
}

async function distanceFromCenter(page: Page) {
	return (await globePosition(page))!.distanceFromCenterMeters;
}

function countTiles(page: Page) {
	const requests: string[] = [];
	page.on('request', (request) => {
		if (request.url().startsWith('https://tiles.mapterhorn.com/')) {
			requests.push(request.url());
		}
	});

	return requests;
}

test.beforeEach(async ({ request, page }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	await page.setViewportSize(DESKTOP);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl @lifecycle Point info on the 3D stage', () => {
	test.use({ reducedMotion: 'reduce' });

	test('takes the terrain under each click, and keeps the mark on it as the camera moves', async ({
		page,
		probe
	}) => {
		await openMountain(page);
		await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
		await page.mouse.click((await at(page, 0.4, 0.7)).x, (await at(page, 0.4, 0.7)).y);
		await framesPass(page, 4);
		await expect(card(page)).toHaveCount(0);
		expect(await mark(page)).toBeNull();

		await toggle(page).click();
		await expect(card(page)).toContainText('Select a point on the map');
		await expect(card(page).getByRole('button', { name: 'Use map center' })).toBeFocused();
		await expect(canvas(page)).toHaveCSS('cursor', 'crosshair');

		const first = await at(page, 0.35, 0.75);
		await page.mouse.click(first.x, first.y);
		await expect(card(page)).toContainText('WGS 84');
		await expect(card(page)).toContainText('1,500 m');
		await expectMarkAt(page, first);
		await expect(elevationCredit(page)).toBeVisible();
		const taken = await shown(page);
		expect(Math.abs(taken.latitude - -32.65)).toBeLessThan(0.5);

		const second = await at(page, 0.65, 0.8);
		await page.mouse.click(second.x, second.y);
		await expectMarkAt(page, second);
		const replaced = await shown(page);
		expect(replaced).not.toEqual(taken);
		const anchored = (await mark(page))!;

		await test.step('a drag, even one that comes back, selects nothing and turns the camera', async () => {
			const from = await at(page, 0.5, 0.65);
			await dragFrom(page, from, { x: 90, y: 20 }, 'left', true);
			await dragFrom(page, from, { x: 90, y: 20 });
			await cameraAtRest(page);

			expect(await shown(page)).toEqual(replaced);
			const moved = (await mark(page))!;
			expect(moved.latitude).toBe(anchored.latitude);
			expect(moved.longitude).toBe(anchored.longitude);
			expect(
				Math.hypot(moved.window!.x - anchored.window!.x, moved.window!.y - anchored.window!.y)
			).toBeGreaterThan(5);
		});

		await test.step('zoom, Reset and the units keep the place', async () => {
			const before = await distanceFromCenter(page);
			await stage(page).getByRole('button', { name: 'Zoom in', exact: true }).click();
			await expect.poll(() => distanceFromCenter(page)).toBeLessThan(before);
			await stage(page).getByRole('button', { name: 'Reset view' }).click();
			await expectCanonicalPose(page, ACONCAGUA.camera);
			await expectMarkAt(page, second);

			await page
				.getByRole('group', { name: 'Units' })
				.getByRole('button', { name: 'Imperial, feet' })
				.click();
			await expect(card(page)).toContainText('4,920 ft');
			expect(await shown(page)).toEqual(replaced);
		});

		await test.step('Use map center takes the middle of the view', async () => {
			await card(page).getByRole('button', { name: 'Use map center' }).click();
			await expectMarkAt(page, await at(page, 0.5, 0.5));
		});

		await card(page).getByRole('button', { name: 'Done' }).click();
		await expect(card(page)).toHaveCount(0);
		await expect(toggle(page)).toBeFocused();
		await expect.poll(() => mark(page)).toBeNull();
		await expect(elevationCredit(page)).toHaveCount(0);
		await expect(canvas(page)).not.toHaveCSS('cursor', 'crosshair');
		expect(await liveViewers(page)).toEqual({ canvases: 1, viewers: 1 });
		expect(await probe.contextsCreated()).toBe(1);
	});

	test('the menu copies without starting the tool, and Point info here takes the place', async ({
		page,
		context
	}) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		const tiles = countTiles(page);
		await openMountain(page);
		const camera = await globePosition(page);
		const point = await at(page, 0.4, 0.7);

		await rightClick(page, point);
		await expect(menu(page)).toBeVisible();
		const opened = (await menu(page).boundingBox())!;
		expect(Math.abs(opened.x - point.x)).toBeLessThan(2);
		expect(Math.abs(opened.y - point.y)).toBeLessThan(2);
		await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');

		await copyHere(page).click();
		await expect(menu(page)).toHaveCount(0);
		await expect(stage(page).getByText('Coordinates copied')).toBeVisible();
		const copied = await page.evaluate(() => navigator.clipboard.readText());
		expect(copied).toMatch(/^-3\d\.\d{5}, -(69|70)\.\d{5}$/);
		await expect(card(page)).toHaveCount(0);
		expect(await mark(page)).toBeNull();
		expect(tiles).toEqual([]);

		await rightClick(page, point);
		await pointInfoHere(page).click();
		await expect(toggle(page)).toHaveAttribute('aria-pressed', 'true');
		await expect(toggle(page)).toBeFocused();
		await expect(card(page)).toContainText('1,500 m');
		await expectMarkAt(page, point);
		const selected = await shown(page);
		const [latitude, longitude] = copied.split(', ').map(Number);
		expect(selected.latitude).toBeCloseTo(latitude!, 4);
		expect(selected.longitude).toBeCloseTo(longitude!, 4);
		expect(await globePosition(page)).toEqual(camera);

		await test.step('Escape, an outside click and a second right-click', async () => {
			const other = await at(page, 0.65, 0.75);
			await rightClick(page, other);
			await expect(menu(page)).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(menu(page)).toHaveCount(0);
			await expect(toggle(page)).toBeFocused();

			await rightClick(page, other);
			const outside = await at(page, 0.3, 0.9);
			await page.mouse.click(outside.x, outside.y);
			await expect(menu(page)).toHaveCount(0);
			await framesPass(page, 4);
			expect(await shown(page)).toEqual(selected);

			const beside = await at(page, 0.2, 0.9);
			await rightClick(page, point);
			await rightClick(page, beside);
			await expect(menu(page)).toHaveCount(1);
			await expect
				.poll(async () => Math.abs((await menu(page).boundingBox())!.x - beside.x))
				.toBeLessThan(2);
			expect(await shown(page)).toEqual(selected);
		});

		await test.step('the wheel dismisses it, and a right-drag zooms without opening it', async () => {
			const middle = await at(page, 0.5, 0.65);
			await page.mouse.move(middle.x, middle.y);
			await page.mouse.wheel(0, -200);
			await expect(menu(page)).toHaveCount(0);
			await cameraAtRest(page);

			const before = await distanceFromCenter(page);
			await dragFrom(page, middle, { x: 0, y: -80 }, 'right');
			await cameraAtRest(page);
			expect(Math.abs((await distanceFromCenter(page)) - before)).toBeGreaterThan(50);
			await expect(menu(page)).toHaveCount(0);
			expect(await shown(page)).toEqual(selected);

			await dragFrom(page, middle, { x: 0, y: 60 }, 'right', true);
			await framesPass(page, 4);
			await expect(menu(page)).toHaveCount(0);
		});

		await test.step('fullscreen keeps the place and dismisses the menu', async () => {
			await rightClick(page, await at(page, 0.6, 0.75));
			await expect(menu(page)).toBeVisible();
			await stage(page).getByRole('button', { name: 'Enter fullscreen' }).click();
			await expect(menu(page)).toHaveCount(0);
			await expect(card(page)).toBeVisible();
			expect(await shown(page)).toEqual(selected);
			await stage(page).getByRole('button', { name: 'Exit fullscreen' }).click();
			await expect(card(page)).toBeVisible();
			expect(await shown(page)).toEqual(selected);
		});

		await test.step('Escape in the card ends the tool', async () => {
			await card(page).getByRole('button', { name: 'Done' }).focus();
			await page.keyboard.press('Escape');
			await expect(card(page)).toHaveCount(0);
			await expect(toggle(page)).toBeFocused();
		});
	});

	test('the sky gives no place, and an unavailable height says so', async ({ page, probe }) => {
		probe.tolerate({
			requests: /tiles\.mapterhorn\.com/,
			errors: /Failed to load resource|status of 500/
		});
		await page.route(MAPTERHORN_TILES, (route) =>
			route.fulfill({ status: 500, headers: { 'access-control-allow-origin': '*' } })
		);
		await openMountain(page);
		await toggle(page).click();
		const ground = await at(page, 0.4, 0.75);
		await page.mouse.click(ground.x, ground.y);
		await expect(card(page)).toContainText('Elevation unavailable');
		const selected = await shown(page);

		// Zoomed far out the globe no longer fills the stage, so its corners are sky.
		const bare = await at(page, 0.3, 0.8);
		await page.mouse.move(bare.x, bare.y);
		await expect
			.poll(
				async () => {
					await page.mouse.wheel(0, 20_000);
					await framesPass(page, 5);

					return distanceFromCenter(page);
				},
				{ timeout: 60_000 }
			)
			.toBeGreaterThan(3e7);
		await cameraAtRest(page);
		const corner = await at(page, 0.17, 0.78);

		await page.mouse.click(corner.x, corner.y);
		await rightClick(page, corner);
		await framesPass(page, 6);

		await expect(menu(page)).toHaveCount(0);
		expect(await shown(page)).toEqual(selected);
	});

	test('ends on another mountain, the atlas and the map, and starts over inactive', async ({
		page,
		probe
	}) => {
		probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
		await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));
		await openMountain(page);
		const push = (url: string) =>
			page.evaluate((target) => {
				void (
					window as Window & { next?: { router: { push(url: string): Promise<boolean> } } }
				).next!.router.push(target);
			}, url);
		const select = async () => {
			await toggle(page).click();
			await card(page).getByRole('button', { name: 'Use map center' }).click();
			await expect(card(page)).toContainText('WGS 84');
		};

		await test.step('the map', async () => {
			await select();
			await stage(page).getByRole('button', { name: 'Topo map' }).click();
			const map = page.getByRole('region', { name: /^Topographic map around/ });
			await expect(map.getByRole('button', { name: 'Zoom in on the map' })).toBeVisible({
				timeout: 60_000
			});
			await expect(card(page)).toHaveCount(0);
			await expect.poll(() => mark(page)).toBeNull();
			const mapToggle = map.getByRole('button', { name: 'Point info', exact: true });
			await expect(mapToggle).toHaveAttribute('aria-pressed', 'false');
			await mapToggle.click();

			await stage(page).getByRole('button', { name: '3D terrain' }).click();
			// The leaving map is inert but still in the page while it fades, with a toggle of its own.
			await expect(page.locator('[data-topo-layer]')).toHaveCount(0);
			await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(card(page)).toHaveCount(0);
		});

		await test.step('another mountain', async () => {
			await select();
			await push(`/mountains/${OLYMPUS.slug}`);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText(OLYMPUS.name);
			await expect(toggle(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(card(page)).toHaveCount(0);
			await expect.poll(() => mark(page)).toBeNull();
		});

		await test.step('the atlas', async () => {
			await select();
			await push('/atlas');
			await expect(page).toHaveURL(/\/atlas$/);
			await expect(toggle(page)).toHaveCount(0);
			await expect(card(page)).toHaveCount(0);
			await expect.poll(() => mark(page)).toBeNull();
			await cameraAtRest(page);
			await rightClick(page, await at(page, 0.5, 0.5));
			await framesPass(page, 6);
			await expect(menu(page)).toHaveCount(0);
		});

		expect(await liveViewers(page)).toEqual({ canvases: 1, viewers: 1 });
	});

	test('the navigation help explains it', async ({ page }) => {
		await openMountain(page);
		await stage(page).getByRole('button', { name: 'How to navigate' }).click();
		const dialog = page.getByRole('dialog', { name: 'How to navigate' });

		await expect(dialog).toContainText('Point info here, or copy the coordinates');
		await dialog.getByRole('tab', { name: 'Touch' }).click();
		await expect(dialog.getByRole('tabpanel')).toContainText('tap the terrain');
		await expect(dialog.getByRole('tabpanel')).not.toContainText('Right-click');
	});
});

test.describe('@webgl @lifecycle Point info on the 3D stage by touch', () => {
	test.use({
		hasTouch: true,
		isMobile: true,
		reducedMotion: 'reduce',
		viewport: { width: 390, height: 844 }
	});

	test('a tap selects; a drag, a pinch and a long press do not', async ({ page }) => {
		test.setTimeout(150_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await openMountain(page);
		await unfoldControls(page);
		await toggle(page).tap();
		const cdp = await page.context().newCDPSession(page);
		const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: Point[]) =>
			cdp.send('Input.dispatchTouchEvent', {
				type,
				touchPoints: points.map((point, id) => ({ ...point, id }))
			});
		const start = await at(page, 0.35, 0.8);

		await page.touchscreen.tap(start.x, start.y);
		await expect(card(page)).toContainText('WGS 84');
		await expectMarkAt(page, start);
		const selected = await shown(page);

		const camera = await globePosition(page);
		await touch('touchStart', start);
		for (let step = 1; step <= 6; step += 1) {
			await touch('touchMove', { x: start.x + step * 15, y: start.y });
		}
		await touch('touchEnd');
		await cameraAtRest(page);
		expect(await globePosition(page)).not.toEqual(camera);
		expect(await shown(page)).toEqual(selected);

		const range = await distanceFromCenter(page);
		const left = await at(page, 0.35, 0.75);
		const right = await at(page, 0.65, 0.75);
		await touch('touchStart', left);
		await touch('touchStart', left, right);
		for (let step = 1; step <= 6; step += 1) {
			await touch(
				'touchMove',
				{ x: left.x - step * 8, y: left.y },
				{ x: right.x + step * 8, y: right.y }
			);
		}
		await touch('touchEnd');
		await cameraAtRest(page);
		expect(await distanceFromCenter(page)).not.toBe(range);
		expect(await shown(page)).toEqual(selected);

		await touch('touchStart', start);
		await page.waitForTimeout(1_700);
		await touch('touchEnd');
		await framesPass(page, 4);
		await expect(menu(page)).toHaveCount(0);
		expect(await shown(page)).toEqual(selected);
		await cdp.detach();
	});
});

test.describe('@webgl Point info layout', () => {
	test.use({ reducedMotion: 'reduce' });

	for (const viewport of [
		DESKTOP,
		{ width: 390, height: 844 },
		{ width: 320, height: 568 },
		{ width: 320, height: 700 },
		{ width: 844, height: 390 }
	]) {
		test(`keeps the controls apart at ${viewport.width}x${viewport.height}`, async ({ page }) => {
			await page.setViewportSize(viewport);
			await openMountain(page);
			if (viewport !== DESKTOP) {
				await unfoldControls(page);
			}
			await toggle(page).click();
			await card(page).getByRole('button', { name: 'Use map center' }).click();
			await expect(card(page)).toContainText('1,500 m');
			await framesPass(page, 4);

			const frame = await frameOf(page);
			const parts: Record<string, { x: number; y: number; width: number; height: number }> = {
				card: (await card(page).boundingBox())!,
				compass: (await compass(page).boundingBox())!,
				switch: (await stage(page).getByRole('group', { name: 'Stage view' }).boundingBox())!,
				credits: (await page.locator('main .cesium-widget-credits').boundingBox())!
			};
			for (const name of [
				'Zoom in',
				'How to navigate',
				'Reset view',
				'Start mountain orbit',
				'Hide mountain markers',
				'Point info',
				'Enter fullscreen'
			]) {
				const button = stage(page).getByRole('button', { name, exact: true });
				if (await button.count()) {
					parts[name] = (await button.boundingBox())!;
				}
			}
			const names = Object.keys(parts);
			if (process.env.SHOTS) {
				await page.screenshot({
					path: `${process.env.SHOTS}/point-info-${viewport.width}x${viewport.height}.png`
				});
			}
			const overlaps: string[] = [];
			for (const [index, a] of names.entries()) {
				for (const b of names.slice(index + 1)) {
					const [p, q] = [parts[a]!, parts[b]!];
					if (
						p.x < q.x + q.width - 1 &&
						q.x < p.x + p.width - 1 &&
						p.y < q.y + q.height - 1 &&
						q.y < p.y + p.height - 1
					) {
						overlaps.push(`${a} / ${b}`);
					}
				}
				const box = parts[a]!;
				expect(box.x, a).toBeGreaterThanOrEqual(frame.x);
				expect(box.x + box.width, a).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
				expect(box.y + box.height, a).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
			}
			expect(overlaps).toEqual([]);
			// Every action stays reachable, scrolled into view where the card is capped.
			await card(page).getByRole('button', { name: 'Done' }).click();
			await expect(card(page)).toHaveCount(0);
		});
	}
});
