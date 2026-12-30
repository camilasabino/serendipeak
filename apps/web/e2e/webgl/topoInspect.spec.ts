import { resetStub, serveMountain, useScenario } from '../ssr/support';
import { DESKTOP, expect, test, unfoldControls } from './support/stage';
import {
	boxes,
	CERRO_TORRE,
	copyCoordinates,
	degreesPerPixel,
	done,
	drag,
	frameOf,
	inspect,
	inspectionCard,
	mapCanvas,
	markCenter,
	markerShownAt,
	MATTERHORN,
	measure,
	measurementCard,
	middleOf,
	MONT_BLANC,
	openTopo,
	overlap,
	ready,
	region,
	shownCoordinates,
	summitCenter,
	summitSettled,
	TAVEUNI,
	type Point
} from './support/topoMap';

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

test.describe('@webgl @lifecycle topographic location inspection', () => {
	test('selects a point, marks it, replaces it, and leaves the camera alone', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, CERRO_TORRE);
		await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
		await inspect(page).click();
		await expect(inspect(page)).toHaveAttribute('aria-pressed', 'true');
		await expect(inspectionCard(page)).toContainText(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
		await summitSettled(page);
		const summit = await summitCenter(page);
		const middle = await middleOf(page);
		const perPixel = await degreesPerPixel(page, CERRO_TORRE.coordinates.latitude);

		const first = { x: middle.x + 100, y: middle.y + 60 };
		await page.mouse.click(first.x, first.y);

		const shown = await shownCoordinates(page);
		expect(shown.longitude).toBeCloseTo(CERRO_TORRE.coordinates.longitude + 100 * perPixel, 2);
		expect(shown.latitude).toBeLessThan(CERRO_TORRE.coordinates.latitude);
		await expect(inspectionCard(page)).toContainText('WGS 84');
		await markerShownAt(page, first, true);
		expect(await summitCenter(page)).toEqual(summit);

		const second = { x: middle.x - 120, y: middle.y + 90 };
		await page.mouse.click(second.x, second.y);

		await expect
			.poll(async () => (await shownCoordinates(page)).longitude)
			.toBeLessThan(CERRO_TORRE.coordinates.longitude);
		await markerShownAt(page, second, true);
		await markerShownAt(page, first, false);
		expect(await summitCenter(page)).toEqual(summit);
	});

	test('takes the map center exactly, to five decimal places', async ({ page, probe }) => {
		await openTopo(page, probe, CERRO_TORRE);
		await inspect(page).click();
		await markCenter(inspectionCard(page)).click();

		await expect(inspectionCard(page).locator('dd')).toHaveText(['49.29060° S', '73.09901° W']);
		await expect(page.getByRole('status').filter({ hasText: 'Selected location' })).toContainText(
			'Selected location: latitude 49.29060 degrees south, longitude 73.09901 degrees west'
		);
	});

	test('keeps the marker on the ground through pan, zoom, resize and fullscreen', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		// Below the card, which reaches past the middle of a map this short, before and after the pan.
		const at = { x: middle.x + 60, y: middle.y + 100 };
		await inspect(page).click();
		await page.mouse.click(at.x, at.y);
		await markerShownAt(page, at, true);
		const result = await inspectionCard(page).locator('dd').allTextContents();

		await test.step('panning carries it, and is not a click', async () => {
			await drag(page, { x: middle.x, y: middle.y + 160 }, { x: middle.x - 70, y: middle.y + 140 });

			await expect(inspectionCard(page).locator('dd')).toHaveText(result);
			await markerShownAt(page, { x: at.x - 70, y: at.y - 20 }, true);
			await markerShownAt(page, at, false);
		});

		await test.step('zooming in spreads it about the middle of the map, by the same factor', async () => {
			await region(page).getByRole('button', { name: 'Zoom in on the map' }).click();
			const from = { x: at.x - 70, y: at.y - 20 };

			await markerShownAt(
				page,
				{ x: middle.x + (from.x - middle.x) * 2, y: middle.y + (from.y - middle.y) * 2 },
				true
			);
			await expect(inspectionCard(page).locator('dd')).toHaveText(result);
		});

		await test.step('the controls that move or restyle the map keep it', async () => {
			await region(page).getByRole('button', { name: 'Return to the summit' }).click();
			await region(page).getByRole('button', { name: 'View surroundings' }).click();
			await region(page).getByRole('button', { name: 'Hide mountain markers' }).click();
			await region(page).getByRole('button', { name: 'Show mountain markers' }).click();
			await page
				.getByRole('group', { name: 'Units' })
				.getByRole('button', { name: 'Imperial, feet' })
				.click();

			await expect(inspectionCard(page).locator('dd')).toHaveText(result);
			await expect(inspect(page)).toHaveAttribute('aria-pressed', 'true');
		});

		await test.step('a resize and fullscreen keep it', async () => {
			await page.setViewportSize({ width: 800, height: 560 });
			await expect.poll(async () => (await frameOf(page)).width).toBe(800);
			await expect(inspectionCard(page).locator('dd')).toHaveText(result);

			await region(page).getByRole('button', { name: 'Enter fullscreen' }).click();
			await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
			await expect(inspectionCard(page).locator('dd')).toHaveText(result);

			await region(page).getByRole('button', { name: 'Exit fullscreen' }).click();
			await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
			await expect(inspectionCard(page).locator('dd')).toHaveText(result);
		});
	});

	test('wraps a longitude past the antimeridian and keeps the marker in view', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, TAVEUNI);
		await inspect(page).click();
		await markCenter(inspectionCard(page)).click();
		await expect(inspectionCard(page).locator('dd').nth(1)).toHaveText('179.97000° E');

		const perPixel = await degreesPerPixel(page, TAVEUNI.coordinates.latitude);
		const pixels = Math.ceil(0.06 / perPixel);
		const frame = await frameOf(page);
		expect(pixels, 'the pan fits in the map').toBeLessThan(frame.width * 0.7);
		const middle = await middleOf(page);
		await drag(
			page,
			{ x: middle.x + pixels / 2, y: middle.y + 90 },
			{ x: middle.x - pixels / 2, y: middle.y + 90 }
		);
		await summitSettled(page);
		await markCenter(inspectionCard(page)).click();

		const { longitude } = await shownCoordinates(page);
		expect(longitude).toBeLessThan(-179);
		expect(longitude).toBeGreaterThanOrEqual(-180);
		// The card reaches past the middle of a map this short, so the ground is pulled down from
		// under it.
		await drag(page, { x: middle.x, y: middle.y + 90 }, { x: middle.x, y: middle.y + 190 });
		await markerShownAt(page, { x: middle.x, y: middle.y + 100 }, true);
	});

	test('copies the coordinates as latitude, longitude', async ({ page, probe, context }) => {
		await context.grantPermissions(['clipboard-read', 'clipboard-write']);
		await openTopo(page, probe, CERRO_TORRE);
		await inspect(page).click();
		await expect(copyCoordinates(page)).toHaveCount(0);

		await markCenter(inspectionCard(page)).click();
		await expect(copyCoordinates(page)).toBeVisible();
		await expect(copyCoordinates(page)).not.toHaveAttribute('aria-disabled');
		const target = (await copyCoordinates(page).boundingBox())!;
		expect(Math.min(target.width, target.height), 'a 44 px target').toBeGreaterThanOrEqual(43.5);
		await copyCoordinates(page).click();

		await expect(inspectionCard(page).getByRole('status')).toHaveText('Coordinates copied');
		expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('-49.29060, -73.09901');
	});

	test('reports a refused clipboard without leaving the card', async ({ page, probe }) => {
		await openTopo(page, probe, CERRO_TORRE);
		await page.evaluate(() => {
			Object.defineProperty(navigator, 'clipboard', {
				configurable: true,
				value: { writeText: () => Promise.reject(new Error('denied')) }
			});
		});
		await inspect(page).click();
		await markCenter(inspectionCard(page)).click();

		await copyCoordinates(page).click();

		await expect(inspectionCard(page).getByRole('status')).toHaveText('Could not copy coordinates');
		await expect(inspectionCard(page)).toBeVisible();
	});

	test('inspects by keyboard: Use map center, or Enter on the map, while the arrow keys pan', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, CERRO_TORRE);

		await test.step('the control opens the card and puts focus on Use map center', async () => {
			await inspect(page).focus();
			await page.keyboard.press('Enter');

			await expect(markCenter(inspectionCard(page))).toBeFocused();
			await expect(markCenter(inspectionCard(page))).toHaveAccessibleDescription(
				'Select a point on the map to view its coordinates and approximate elevation.'
			);
		});

		await test.step('Use map center selects the middle and keeps focus', async () => {
			await page.keyboard.press('Enter');

			await expect(inspectionCard(page).locator('dd').nth(1)).toHaveText('73.09901° W');
			await expect(markCenter(inspectionCard(page))).toBeFocused();
		});

		await test.step('the arrow keys pan, and Enter on the map replaces the place', async () => {
			await mapCanvas(page).focus();
			for (let press = 0; press < 3; press += 1) {
				await page.keyboard.press('ArrowRight');
			}
			await summitSettled(page);
			await page.keyboard.press('Enter');

			await expect
				.poll(async () => (await shownCoordinates(page)).longitude)
				.toBeGreaterThan(CERRO_TORRE.coordinates.longitude);
		});

		await test.step('Escape leaves the mode and returns focus to the control', async () => {
			await markCenter(inspectionCard(page)).focus();
			await page.keyboard.press('Escape');

			await expect(inspectionCard(page)).toHaveCount(0);
			await expect(inspect(page)).toBeFocused();
			await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
		});

		await test.step('Done does the same', async () => {
			await inspect(page).click();
			await done(inspectionCard(page)).click();

			await expect(inspectionCard(page)).toHaveCount(0);
			await expect(inspect(page)).toBeFocused();
		});
	});

	test('inspecting and measuring exclude each other, and neither leaves anything behind', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, CERRO_TORRE);
		const middle = await middleOf(page);
		const a = { x: middle.x - 120, y: middle.y + 80 };
		const b = { x: middle.x + 120, y: middle.y + 80 };

		await test.step('starting to inspect takes a measurement away', async () => {
			await measure(page).click();
			await page.mouse.click(a.x, a.y);
			await expect(measurementCard(page)).toContainText('Select the next point');
			await markerShownAt(page, a, true);

			await inspect(page).click();

			await expect(measurementCard(page)).toHaveCount(0);
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(inspect(page)).toHaveAttribute('aria-pressed', 'true');
			await markerShownAt(page, a, false);
			await expect(markCenter(inspectionCard(page))).toBeFocused();
		});

		await test.step('only the inspection takes the click', async () => {
			await page.mouse.click(b.x, b.y);

			await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
			await markerShownAt(page, b, true);
		});

		await test.step('starting to measure takes the inspection away', async () => {
			await measure(page).click();

			await expect(inspectionCard(page)).toHaveCount(0);
			await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
			await markerShownAt(page, b, false);
			await expect(measurementCard(page)).toContainText('Select the first point');
		});

		await test.step('only the measurement takes the next clicks, and it still measures', async () => {
			await page.mouse.click(a.x, a.y);
			await page.mouse.click(b.x, b.y);

			await expect(measurementCard(page)).toContainText('Total distance');
			await expect(inspectionCard(page)).toHaveCount(0);
		});

		await test.step('with neither on, a click on the map does nothing', async () => {
			await measure(page).click();
			await expect(measurementCard(page)).toHaveCount(0);
			await page.mouse.click(middle.x, middle.y + 120);

			await expect(inspectionCard(page)).toHaveCount(0);
			await expect(measurementCard(page)).toHaveCount(0);
		});
	});

	test('a click on a control, the credit or the scale is not a place', async ({ page, probe }) => {
		await openTopo(page, probe, MONT_BLANC);
		await inspect(page).click();

		await region(page).getByRole('button', { name: 'Zoom in on the map' }).click();
		await region(page)
			.locator('.maplibregl-ctrl-attrib')
			.click({ position: { x: 4, y: 4 } });
		await region(page).getByRole('group', { name: 'Map scale' }).click({ force: true });

		await expect(inspectionCard(page)).toContainText(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
	});

	test('a neighbouring summit opened from the map clears the inspection', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, MONT_BLANC);
		await expect(region(page).locator('[data-nearby-slug]').first()).toBeAttached();
		await inspect(page).click();
		const middle = await middleOf(page);
		await page.mouse.click(middle.x - 120, middle.y + 80);
		await expect(inspectionCard(page)).toContainText('WGS 84');

		const neighbour = region(page).locator('[data-nearby-slug="matterhorn"]').first();
		await expect(neighbour).toBeVisible();
		await neighbour.click({ force: true });
		await expect(page).toHaveURL(/\/mountains\/matterhorn/);
		const topo = page.getByRole('button', { name: 'Topo map' });
		if ((await topo.getAttribute('aria-pressed')) !== 'true') {
			await topo.click();
		}
		await expect(ready(page)).toBeVisible({ timeout: 60_000 });

		await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
		await expect(inspectionCard(page)).toHaveCount(0);
	});

	test('a neighbour the card leaves no room is hidden until the card closes', async ({
		page,
		probe
	}) => {
		// Narrow enough for the card to reach over where the neighbour's chip sits.
		await page.setViewportSize({ width: 900, height: 600 });
		await openTopo(page, probe, MONT_BLANC);
		const neighbour = region(page).locator('[data-nearby-slug="matterhorn"]').first();
		await expect(neighbour).toBeVisible();

		await inspect(page).click();
		const middle = await middleOf(page);
		await page.mouse.click(middle.x - 120, middle.y + 80);
		await expect(neighbour).toHaveAttribute('data-hidden', 'no-room');
		await expect(neighbour).toBeHidden();

		await done(inspectionCard(page)).click();
		await expect(inspectionCard(page)).toHaveCount(0);
		await expect(neighbour).toBeVisible();
		await expect(neighbour).not.toHaveAttribute('data-hidden');
	});

	test('returning to 3D takes the card, the marker and the map with it', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, MONT_BLANC);
		await inspect(page).click();
		const middle = await middleOf(page);
		const at = { x: middle.x - 120, y: middle.y + 80 };
		await page.mouse.click(at.x, at.y);
		await markerShownAt(page, at, true);

		await page.getByRole('button', { name: '3D terrain' }).click();
		await expect(region(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Topo map' }).click();
		await expect(ready(page)).toBeVisible({ timeout: 60_000 });

		await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
		await expect(inspectionCard(page)).toHaveCount(0);
		await markerShownAt(page, at, false);
	});

	test('keeps the card clear of the controls when the help is open, and explains the tool', async ({
		page,
		probe
	}) => {
		await openTopo(page, probe, MONT_BLANC);
		await inspect(page).click();
		await expect(inspectionCard(page)).toBeVisible();

		await region(page).getByRole('button', { name: 'How to navigate' }).click();
		await expect(inspectionCard(page)).toBeHidden();
		await expect(page.getByRole('dialog', { name: 'How to navigate' })).toContainText('Point info');

		await page.keyboard.press('Escape');
		await expect(inspectionCard(page)).toBeVisible();
	});
});

test.describe('@webgl @lifecycle topographic inspection on touch screens', () => {
	test.use({ hasTouch: true, isMobile: true });

	async function gesture(
		page: import('@playwright/test').Page,
		fingers: { from: Point; to: Point }[]
	) {
		const cdp = await page.context().newCDPSession(page);
		const at = (progress: number) =>
			fingers.map(({ from, to }, id) => ({
				x: from.x + (to.x - from.x) * progress,
				y: from.y + (to.y - from.y) * progress,
				id
			}));
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(0) });
		for (let step = 1; step <= 10; step += 1) {
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: at(step / 10) });
		}
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await cdp.detach();
	}

	test('a deliberate tap selects; scrolling, dragging and pinching never do', async ({
		page,
		probe
	}) => {
		test.setTimeout(150_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await openTopo(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await inspect(page).click();
		const prompt = inspectionCard(page).locator('p').nth(1);
		await expect(prompt).toHaveText(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
		const frame = await frameOf(page);
		const at = { x: frame.x + frame.width * 0.5, y: frame.y + frame.height * 0.6 };
		const opening = (await summitCenter(page)).x;

		await test.step('a one-finger swipe scrolls the page and selects nothing', async () => {
			const before = await page.evaluate(() => window.scrollY);
			await gesture(page, [{ from: at, to: { x: at.x, y: at.y - 160 } }]);

			await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
			await expect(prompt).toHaveText(
				'Select a point on the map to view its coordinates and approximate elevation.'
			);
			await page.evaluate(() => window.scrollTo(0, 0));
		});

		await test.step('a two-finger drag moves the map and selects nothing', async () => {
			const from = await frameOf(page);
			const start = { x: from.x + from.width * 0.6, y: from.y + from.height * 0.6 };
			await gesture(page, [
				{ from: start, to: { x: start.x - 90, y: start.y } },
				{ from: { x: start.x + 40, y: start.y }, to: { x: start.x - 50, y: start.y } }
			]);

			await expect.poll(async () => (await summitCenter(page)).x - opening).toBeLessThan(-40);
			await expect(prompt).toHaveText(
				'Select a point on the map to view its coordinates and approximate elevation.'
			);
		});

		await test.step('a pinch zooms the map and selects nothing', async () => {
			const from = await frameOf(page);
			const start = { x: from.x + from.width * 0.5, y: from.y + from.height * 0.6 };
			await gesture(page, [
				{ from: { x: start.x - 20, y: start.y }, to: { x: start.x - 90, y: start.y } },
				{ from: { x: start.x + 20, y: start.y }, to: { x: start.x + 90, y: start.y } }
			]);

			await expect(prompt).toHaveText(
				'Select a point on the map to view its coordinates and approximate elevation.'
			);
		});

		await test.step('a tap selects, and a later tap replaces', async () => {
			const from = await frameOf(page);
			const first = { x: from.x + from.width * 0.35, y: from.y + from.height * 0.65 };
			const second = { x: from.x + from.width * 0.7, y: from.y + from.height * 0.65 };
			await page.touchscreen.tap(first.x, first.y);
			await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
			const before = await shownCoordinates(page);
			await markerShownAt(page, first, true);

			await page.touchscreen.tap(second.x, second.y);

			await expect
				.poll(async () => (await shownCoordinates(page)).longitude)
				.toBeGreaterThan(before.longitude);
			await markerShownAt(page, second, true);
		});
	});

	test('a double tap zooms the map and selects at most one point', async ({ page, probe }) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await openTopo(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await inspect(page).click();
		const frame = await frameOf(page);
		const at = { x: frame.x + frame.width * 0.3, y: frame.y + frame.height * 0.7 };
		const opening = (await summitCenter(page)).x;

		const cdp = await page.context().newCDPSession(page);
		for (let tap = 0; tap < 2; tap += 1) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchStart',
				touchPoints: [{ x: at.x, y: at.y, id: 1 }]
			});
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		}
		await cdp.detach();

		await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
		await expect
			.poll(async () => Math.abs((await summitCenter(page)).x - opening))
			.toBeGreaterThan(20);
	});

	test('one-finger map mode drags without selecting, and still takes a tap', async ({
		page,
		probe
	}) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await openTopo(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await inspect(page).click();
		await unfoldControls(page);
		await region(page).getByRole('button', { name: 'Move the map with one finger' }).click();
		const frame = await frameOf(page);
		const start = { x: frame.x + frame.width * 0.7, y: frame.y + frame.height * 0.6 };
		const opening = (await summitCenter(page)).x;

		await gesture(page, [{ from: start, to: { x: start.x - 120, y: start.y } }]);

		await expect.poll(async () => (await summitCenter(page)).x - opening).toBeLessThan(-60);
		await expect(inspectionCard(page).locator('dd')).toHaveCount(0);

		await page.touchscreen.tap(frame.x + frame.width * 0.4, frame.y + frame.height * 0.7);
		await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
	});
});

test.describe('@webgl @lifecycle topographic inspection layout', () => {
	const VIEWPORTS = [
		{ name: '320 px', width: 320, height: 700, touch: true },
		{ name: '390 px', width: 390, height: 700, touch: true },
		{ name: 'mobile landscape', width: 740, height: 360, touch: true },
		{ name: 'desktop', width: 1280, height: 800, touch: false }
	];

	for (const viewport of VIEWPORTS) {
		test.describe(viewport.name, () => {
			test.use({ hasTouch: viewport.touch, isMobile: viewport.touch });

			test(`keeps the toolbar and the card clear of every control at ${viewport.name}`, async ({
				page,
				probe
			}) => {
				test.setTimeout(120_000);
				await page.setViewportSize({ width: viewport.width, height: viewport.height });
				await openTopo(page, probe, CERRO_TORRE, { stageReady: false });
				const frame = await frameOf(page);
				if (viewport.touch) {
					await unfoldControls(page);
				}

				const controls = async () => [
					...(await boxes(
						region(page).locator('button:not([data-inspection-panel] button)'),
						'button'
					)),
					...(await boxes(page.getByRole('group', { name: 'Stage view' }), 'stage switch')),
					...(await boxes(region(page).locator('.maplibregl-ctrl-attrib'), 'credit')),
					...(await boxes(region(page).locator('.maplibregl-ctrl-scale'), 'scale')),
					...(await boxes(
						region(page).locator(
							'.maplibregl-ctrl-bottom-left > .maplibregl-ctrl, .maplibregl-ctrl-bottom-right > .maplibregl-ctrl'
						),
						'corner'
					))
				];
				const distinct = (list: Awaited<ReturnType<typeof controls>>) =>
					list.filter(
						(box, index) =>
							list.findIndex(
								(other) =>
									other.left === box.left &&
									other.top === box.top &&
									other.right === box.right &&
									other.bottom === box.bottom
							) === index
					);

				await test.step('every toolbar button is pressable and clear of every other control', async () => {
					const all = distinct(await controls());
					for (const button of all.filter((box) => box.name === 'button')) {
						expect(button.right - button.left, 'wide enough to press').toBeGreaterThanOrEqual(43);
						expect(button.bottom - button.top, 'tall enough to press').toBeGreaterThanOrEqual(43);
					}
					for (const [index, one] of all.entries()) {
						for (const other of all.slice(index + 1)) {
							// The legend's own button sits in the same corner stack as its control box.
							if (one.name === 'corner' || other.name === 'corner') continue;
							expect(overlap(one, other), `${one.name} and ${other.name}`).toBe(false);
						}
					}
				});

				await inspect(page).click();
				for (const state of ['awaiting a point', 'with a place']) {
					if (state === 'with a place') {
						await markCenter(inspectionCard(page)).click();
						await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
					}
					await test.step(`the card, ${state}`, async () => {
						const card = (await boxes(inspectionCard(page), 'card'))[0]!;
						expect(card.left, 'inside the map').toBeGreaterThanOrEqual(frame.x);
						expect(card.right, 'inside the map').toBeLessThanOrEqual(frame.x + frame.width);
						for (const other of await controls()) {
							expect(overlap(card, other), `card and ${other.name}`).toBe(false);
						}
						for (const button of await boxes(
							inspectionCard(page).getByRole('button'),
							'card button'
						)) {
							expect(button.bottom - button.top, 'tall enough to press').toBeGreaterThanOrEqual(
								viewport.touch ? 43 : 31
							);
						}
					});
				}
			});
		});
	}

	test('keeps the card and the toolbar clear in fullscreen', async ({ page, probe }) => {
		test.setTimeout(120_000);
		await openTopo(page, probe, CERRO_TORRE);
		await inspect(page).click();
		await markCenter(inspectionCard(page)).click();
		await region(page).getByRole('button', { name: 'Enter fullscreen' }).click();
		await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);

		const card = (await boxes(inspectionCard(page), 'card'))[0]!;
		const others = [
			...(await boxes(
				region(page).locator('button:not([data-inspection-panel] button)'),
				'button'
			)),
			...(await boxes(page.getByRole('group', { name: 'Stage view' }), 'stage switch'))
		];
		for (const other of others) {
			expect(overlap(card, other), `card and ${other.name}`).toBe(false);
		}
	});
});
