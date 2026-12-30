import type { Locator, Page } from '@playwright/test';
import { resetStub, serveMountain, useScenario } from '../ssr/support';
import { summitZoom } from '../../src/topo/summitView';
import {
	ACONCAGUA,
	DESKTOP,
	expect,
	expectReadyStage,
	framesPass,
	test,
	unfoldControls,
	type StageProbe
} from './support/stage';
import { drag } from './support/topoMap';

const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
const FLAT_STYLE = {
	version: 8,
	name: 'e2e',
	sources: {},
	layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#2b3a2f' } }]
};

const MONT_BLANC = {
	...ACONCAGUA,
	slug: 'mont-blanc',
	name: 'Mont Blanc',
	coordinates: { latitude: 45.8327056, longitude: 6.8651706 },
	elevationMeters: 4807
};
const MATTERHORN = {
	...ACONCAGUA,
	slug: 'matterhorn',
	name: 'Matterhorn',
	coordinates: { latitude: 45.9764263, longitude: 7.6586024 },
	elevationMeters: 4478
};
const CERRO_TORRE = {
	...ACONCAGUA,
	slug: 'cerro-torre',
	name: 'Cerro Torre',
	coordinates: { latitude: -49.2906, longitude: -73.09901 },
	elevationMeters: 3133
};

const TAVEUNI = {
	...ACONCAGUA,
	slug: 'taveuni',
	name: 'Taveuni',
	coordinates: { latitude: -16.85, longitude: 179.97 },
	elevationMeters: 1241
};

const EQUATOR_METERS = 40_075_016.686;
const KILOMETERS_PER_MILE = 1.609344;

const region = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
const ready = (page: Page) => region(page).getByRole('button', { name: 'Zoom in on the map' });
const measure = (page: Page) => region(page).getByRole('button', { name: 'Measure distance' });
const card = (page: Page) => region(page).getByRole('group', { name: 'Distance measurement' });
const markCenter = (page: Page) => card(page).getByRole('button', { name: 'Use map center' });
const undo = (page: Page) => card(page).getByRole('button', { name: 'Undo last point' });
const finish = (page: Page) => card(page).getByRole('button', { name: 'Finish measurement' });
const clear = (page: Page) => card(page).getByRole('button', { name: 'Clear' });
const newMeasurement = (page: Page) => card(page).getByRole('button', { name: 'New measurement' });
const done = (page: Page) => card(page).getByRole('button', { name: 'Done' });
const prompt = (page: Page) => card(page).locator('p').nth(1);
const segments = (page: Page) => card(page).getByText(/^\d+ segments?$/);
const mapCanvas = (page: Page) => region(page).locator('canvas.maplibregl-canvas');
const units = (page: Page) => page.getByRole('group', { name: 'Units' });
const marks = (page: Page) => region(page).locator('[data-nearby-slug]');

interface Point {
	x: number;
	y: number;
}

async function open(
	page: Page,
	probe: StageProbe,
	mountain: { slug: string },
	{ stageReady = true, style = FLAT_STYLE as object | undefined } = {}
) {
	// Strict Mode builds the map twice in development; MapLibre cancels the first one's style request.
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
	if (style) {
		await page.route(STYLE_URL, (route) => route.fulfill({ json: style }));
	}
	await page.goto(`/mountains/${mountain.slug}`);
	if (stageReady) {
		await expectReadyStage(page);
	}
	await page.getByRole('button', { name: 'Topo map' }).click();
	await expect(ready(page)).toBeVisible({ timeout: 60_000 });
}

async function frameOf(page: Page) {
	return (await region(page).boundingBox())!;
}

async function middleOf(page: Page): Promise<Point> {
	const frame = await frameOf(page);

	return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

/** One distance as the card words it, in kilometers or miles, whichever unit it is shown in. */
async function figure(page: Page): Promise<{ value: number; unit: string }> {
	const text = (await card(page).locator('[data-measurement-figure]').textContent())!
		.replace(/[,\s]+/g, ' ')
		.trim();
	const [, value, unit] = /^([\d.]+|<1) (m|km|ft|mi)$/.exec(text) ?? [];
	expect(unit, `a figure in a known unit: ${text}`).toBeDefined();

	return { value: value === '<1' ? 0 : Number(value), unit: unit! };
}

async function kilometers(page: Page): Promise<number> {
	const { value, unit } = await figure(page);

	return {
		m: value / 1000,
		km: value,
		ft: (value * 0.3048) / 1000,
		mi: value * KILOMETERS_PER_MILE
	}[unit as 'm' | 'km' | 'ft' | 'mi'];
}

/** The ground a CSS pixel covers where the map opens on the summit, from the map's own zoom rule. */
async function metersPerPixel(page: Page, latitude: number): Promise<number> {
	const { width, height } = await frameOf(page);
	const zoom = summitZoom(latitude, { width, height });

	return (EQUATOR_METERS * Math.cos((latitude * Math.PI) / 180)) / 512 / 2 ** zoom;
}

type Rgb = readonly [number, number, number];

/** The colours of a square of the page around a point, read from a screenshot of what was drawn. */
async function patch(page: Page, point: Point, radius = 2): Promise<Rgb[]> {
	const png = (await page.screenshot()).toString('base64');

	return page.evaluate(
		async ({ png, point, radius }) => {
			const bytes = Uint8Array.from(atob(png), (character) => character.charCodeAt(0));
			const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
			const scale = bitmap.width / window.innerWidth;
			const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
			const context = canvas.getContext('2d')!;
			context.drawImage(bitmap, 0, 0);
			const side = (radius * 2 + 1) * scale;
			const { data } = context.getImageData(
				Math.round((point.x - radius) * scale),
				Math.round((point.y - radius) * scale),
				Math.round(side),
				Math.round(side)
			);
			const colours: [number, number, number][] = [];
			for (let index = 0; index < data.length; index += 4) {
				colours.push([data[index]!, data[index + 1]!, data[index + 2]!]);
			}

			return colours;
		},
		{ png, point, radius }
	);
}

const isPaper = ([r, g, b]: Rgb) => r > 215 && g > 210 && b > 200;
const isInk = ([r, g, b]: Rgb) => r < 45 && g < 45 && b < 45;

/** Whether the line's pale stroke is on screen at a point; polled, as software GL paints slowly. */
async function lineShownAt(page: Page, point: Point, shown: boolean) {
	await expect
		.poll(async () => (await patch(page, point)).some(isPaper), { message: 'the line' })
		.toBe(shown);
}

async function endpointShownAt(page: Page, point: Point, shown: boolean) {
	await expect
		.poll(async () => (await patch(page, point, 1)).filter(isInk).length >= 5, {
			message: 'the endpoint'
		})
		.toBe(shown);
}

/** Points along a segment, away from its ends, where a dashed line is drawn. */
function along(from: Point, to: Point, fractions = [0.3, 0.4, 0.5, 0.6, 0.7]): Point[] {
	return fractions.map((t) => ({
		x: from.x + (to.x - from.x) * t,
		y: from.y + (to.y - from.y) * t
	}));
}

/** Whether a dashed line is on screen along a segment: some dash lands on a sample. */
async function dashedAlong(page: Page, from: Point, to: Point, shown: boolean) {
	await expect
		.poll(
			async () => {
				for (const point of along(from, to)) {
					if ((await patch(page, point, 3)).some(isPaper)) return true;
				}

				return false;
			},
			{ message: 'the dashed line' }
		)
		.toBe(shown);
}

/** Whether the preview's end disc, pale and ringed in dark, is on screen at a point. */
async function previewEndAt(page: Page, point: Point, shown: boolean) {
	await expect
		.poll(async () => (await patch(page, point, 1)).filter(isPaper).length >= 4, {
			message: 'the preview end'
		})
		.toBe(shown);
}

/** Resolves once two reads of the summit's place agree, so the map's easing has finished. */
async function summitSettled(page: Page) {
	let last = '';
	await expect
		.poll(async () => {
			const box = await region(page)
				.getByRole('img', { name: /summit/ })
				.boundingBox();
			const now = JSON.stringify(box);
			const same = now === last;
			last = now;

			return same;
		})
		.toBe(true);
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

test.describe('@webgl @lifecycle topographic distance measurement', () => {
	test('measures two points, draws the line, extends it, and clears and exits on request', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		const a = { x: middle.x - 150, y: middle.y + 70 };
		const b = { x: middle.x + 170, y: middle.y + 70 };
		const between = { x: (a.x + b.x) / 2, y: a.y };

		await test.step('the control starts a mode that waits for the first point', async () => {
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(card(page)).toHaveCount(0);

			await measure(page).click();

			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
			await expect(card(page)).toContainText('Select the first point');
			await expect(
				page.getByRole('status').filter({ hasText: 'Select the first point' })
			).toBeAttached();
		});

		await test.step('the first click places point A and asks for the second', async () => {
			await page.mouse.click(a.x, a.y);

			await expect(card(page)).toContainText('Select the next point');
			await endpointShownAt(page, a, true);
			await lineShownAt(page, between, false);
		});

		await test.step('the second click draws the line and states the straight-line distance', async () => {
			await page.mouse.click(b.x, b.y);

			await expect(card(page)).toContainText('Total distance');
			await endpointShownAt(page, b, true);
			await lineShownAt(page, between, true);
			const expected =
				((b.x - a.x) * (await metersPerPixel(page, MONT_BLANC.coordinates.latitude))) / 1000;
			expect(await kilometers(page)).toBeGreaterThan(expected * 0.985);
			expect(await kilometers(page)).toBeLessThan(expected * 1.015);
			await expect(card(page)).not.toContainText(/walk|route|elevation/i);
		});

		await test.step('the neighbours’ marks keep clear of the card', async () => {
			await expect
				.poll(async () => {
					const cardBox = (await boxes(card(page), 'card'))[0]!;
					const chips = await boxes(
						marks(page).locator('[data-part="chip"], [data-part="label"]'),
						'mark'
					);

					return chips.length > 0 ? chips.filter((chip) => overlap(cardBox, chip)).length : -1;
				})
				.toBe(0);
		});

		await test.step('two points do not finish it: a further click extends the path', async () => {
			const twoLegs = await kilometers(page);
			await expect(segments(page)).toHaveText('1 segment');
			const c = { x: middle.x + 120, y: middle.y + 170 };

			await page.mouse.click(c.x, c.y);

			await expect(segments(page)).toHaveText('2 segments');
			expect(await kilometers(page)).toBeGreaterThan(twoLegs);
			await endpointShownAt(page, c, true);
			await lineShownAt(page, { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 }, true);
		});

		await test.step('Clear starts a new measurement without leaving the mode', async () => {
			await clear(page).click();

			await expect(card(page)).toContainText('Select the first point');
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
			await lineShownAt(page, between, false);
			await endpointShownAt(page, a, false);
			await endpointShownAt(page, b, false);
		});

		await test.step('Done leaves the mode, takes the overlay away and returns focus to the control', async () => {
			await page.mouse.click(a.x, a.y);
			await page.mouse.click(b.x, b.y);
			await lineShownAt(page, between, true);

			await done(page).click();

			await expect(card(page)).toHaveCount(0);
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(measure(page)).toBeFocused();
			await lineShownAt(page, between, false);
			await endpointShownAt(page, a, false);
		});

		await test.step('with the mode off, a click does nothing and the toolbar button turns it on again', async () => {
			await page.mouse.click(a.x, a.y);
			await expect(card(page)).toHaveCount(0);

			await measure(page).click();
			await expect(card(page)).toContainText('Select the first point');
			await measure(page).click();
			await expect(card(page)).toHaveCount(0);
		});
	});

	test('rewords the result at once when the units change, without measuring again', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		await measure(page).click();
		await page.mouse.click(middle.x - 200, middle.y + 70);
		await page.mouse.click(middle.x + 200, middle.y + 70);
		await expect(card(page)).toContainText('Total distance');
		const metric = await kilometers(page);

		await units(page).getByRole('button', { name: 'Imperial, feet' }).click();
		const { unit } = await figure(page);
		const imperial = await kilometers(page);

		expect(['ft', 'mi']).toContain(unit);
		expect(Math.abs(imperial - metric) / metric).toBeLessThan(0.01);

		await units(page).getByRole('button', { name: 'Metric, meters' }).click();
		expect((await figure(page)).unit).toMatch(/^(m|km)$/);
		expect(await kilometers(page)).toBeCloseTo(metric, 5);
	});

	test('anchors the points to the ground through pan, zoom, resize and fullscreen', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		const a = { x: middle.x - 120, y: middle.y + 80 };
		const b = { x: middle.x + 120, y: middle.y + 80 };
		const c = { x: middle.x + 120, y: middle.y + 170 };
		await measure(page).click();
		await page.mouse.click(a.x, a.y);
		await page.mouse.click(b.x, b.y);
		await page.mouse.click(c.x, c.y);
		await expect(segments(page)).toHaveText('2 segments');
		const result = await card(page).textContent();
		const settled = async () => {
			let last = '';
			await expect
				.poll(async () => {
					const now = JSON.stringify(await patch(page, a, 1));
					const same = now === last;
					last = now;

					return same;
				})
				.toBe(true);
		};

		await test.step('panning carries the points with the map, and is not a click', async () => {
			// The card sits at the top of the map and takes a press that lands on it, so the drag starts below it.
			await drag(page, { x: middle.x, y: middle.y + 30 }, { x: middle.x - 70, y: middle.y + 10 });

			await expect(card(page)).toHaveText(result!);
			await endpointShownAt(page, { x: a.x - 70, y: a.y - 20 }, true);
			await endpointShownAt(page, { x: b.x - 70, y: b.y - 20 }, true);
			await endpointShownAt(page, { x: c.x - 70, y: c.y - 20 }, true);
			await endpointShownAt(page, a, false);
		});

		await test.step('zooming in spreads them about the middle of the map, by the same factor', async () => {
			await region(page).getByRole('button', { name: 'Zoom in on the map' }).click();
			const from = { x: a.x - 70, y: a.y - 20 };
			const target = {
				x: middle.x + (from.x - middle.x) * 2,
				y: middle.y + (from.y - middle.y) * 2
			};

			await endpointShownAt(page, target, true);
			await settled();
			await expect(card(page)).toHaveText(result!);
		});

		await test.step('Return to the summit moves the map, not the points', async () => {
			await region(page).getByRole('button', { name: 'Return to the summit' }).click();
			await settled();

			await expect(card(page)).toHaveText(result!);
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
		});

		await test.step('a resize keeps the measurement', async () => {
			await page.setViewportSize({ width: 800, height: 560 });
			await expect.poll(async () => (await frameOf(page)).width).toBe(800);

			await expect(card(page)).toHaveText(result!);
		});

		await test.step('fullscreen keeps it, and so does leaving fullscreen', async () => {
			await region(page).getByRole('button', { name: 'Enter fullscreen' }).click();
			await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
			await expect(card(page)).toHaveText(result!);
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');

			await region(page).getByRole('button', { name: 'Exit fullscreen' }).click();
			await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
			await expect(card(page)).toHaveText(result!);
		});
	});

	test('leaves every other control working, and a click on one never places a point', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		await measure(page).click();
		await expect(card(page)).toContainText('Select the first point');

		await test.step('zoom, the legend and the markers switch are the map’s own', async () => {
			await region(page).getByRole('button', { name: 'Zoom in on the map' }).click();
			await region(page).getByRole('button', { name: 'Zoom out on the map' }).click();
			await region(page).getByRole('button', { name: 'Show or hide the legend' }).click();
			await expect(region(page).locator('.maplibre-legend-control-panel')).toBeVisible();
			await expect(card(page)).toContainText('Select the first point');
			await page.keyboard.press('Escape');
			await region(page).getByRole('button', { name: 'Hide mountain markers' }).click();
			await region(page).getByRole('button', { name: 'Show mountain markers' }).click();

			await expect(card(page)).toContainText('Select the first point');
		});

		await test.step('the credit and the scale are not places either', async () => {
			await region(page)
				.locator('.maplibregl-ctrl-attrib')
				.click({ position: { x: 4, y: 4 } });
			// The scale lets every pointer through, so Playwright sees the map there; the click is real.
			await region(page).getByRole('group', { name: 'Map scale' }).click({ force: true });

			await expect(card(page)).toContainText('Select the first point');
		});

		await test.step('hiding the markers does not touch a measurement', async () => {
			const middle = await middleOf(page);
			await page.mouse.click(middle.x - 120, middle.y + 80);
			await page.mouse.click(middle.x + 120, middle.y + 80);
			await expect(card(page)).toContainText('Total distance');
			await lineShownAt(page, { x: middle.x, y: middle.y + 80 }, true);

			await region(page).getByRole('button', { name: 'Hide mountain markers' }).click();

			await lineShownAt(page, { x: middle.x, y: middle.y + 80 }, true);
			await endpointShownAt(page, { x: middle.x - 120, y: middle.y + 80 }, true);
			await region(page).getByRole('button', { name: 'Show mountain markers' }).click();
		});

		await test.step('View surroundings and Return to the summit leave the points alone', async () => {
			const result = await card(page).textContent();
			await region(page).getByRole('button', { name: 'View surroundings' }).click();
			await region(page).getByRole('button', { name: 'Return to the summit' }).click();

			await expect(card(page)).toHaveText(result!);
		});

		await test.step('the map stays north-up and flat while measuring', async () => {
			await mapCanvas(page).focus();
			await page.keyboard.press('Shift+ArrowRight');
			const middle = await middleOf(page);
			await page.mouse.move(middle.x, middle.y);
			await page.mouse.down({ button: 'right' });
			await page.mouse.move(middle.x + 100, middle.y + 10, { steps: 6 });
			await page.mouse.up({ button: 'right' });

			await expect(
				region(page).locator('.maplibregl-ctrl-bottom-right > [aria-hidden="true"]')
			).toBeVisible();
		});
	});

	test('a neighbouring summit opened from the map clears the measurement', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		await expect(marks(page).first()).toBeAttached();
		await measure(page).click();
		const middle = await middleOf(page);
		await page.mouse.click(middle.x - 120, middle.y + 80);

		await region(page).locator('[data-nearby-slug="matterhorn"]').first().click({ force: true });
		await expect(page).toHaveURL(/\/mountains\/matterhorn/);
		const topo = page.getByRole('button', { name: 'Topo map' });
		if ((await topo.getAttribute('aria-pressed')) !== 'true') {
			await topo.click();
		}
		await expect(ready(page)).toBeVisible({ timeout: 60_000 });

		await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
		await expect(card(page)).toHaveCount(0);
	});

	test('returning to 3D takes the whole overlay and the map with it', async ({ page, probe }) => {
		await open(page, probe, MONT_BLANC);
		await measure(page).click();
		const middle = await middleOf(page);
		await page.mouse.click(middle.x - 120, middle.y + 80);
		await page.mouse.click(middle.x + 120, middle.y + 80);
		await expect(card(page)).toContainText('Total distance');

		await page.getByRole('button', { name: '3D terrain' }).click();
		await expect(region(page)).toHaveCount(0);
		await page.getByRole('button', { name: 'Topo map' }).click();
		await expect(ready(page)).toBeVisible({ timeout: 60_000 });

		await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
		await expect(card(page)).toHaveCount(0);
		await lineShownAt(page, { x: middle.x, y: middle.y + 80 }, false);
	});

	test('picks by keyboard: Use map center, or Enter on the map, while the arrow keys pan', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);

		await test.step('the control opens the card and puts focus on Use map center', async () => {
			await measure(page).focus();
			await page.keyboard.press('Enter');

			await expect(markCenter(page)).toBeFocused();
			await expect(markCenter(page)).toHaveAccessibleDescription(/^Select the first point/);
		});

		await test.step('Use map center takes the first point', async () => {
			await page.keyboard.press('Enter');

			await expect(card(page)).toContainText('Select the next point');
			await expect(markCenter(page)).toBeFocused();
		});

		await test.step('the arrow keys pan the map, and Enter on it takes the second point', async () => {
			await mapCanvas(page).focus();
			for (let press = 0; press < 3; press += 1) {
				await page.keyboard.press('ArrowRight');
			}
			await expect(card(page)).toContainText('Select the next point');
			await summitSettled(page);
			await page.keyboard.press('Enter');

			await expect(card(page)).toContainText('Total distance');
			expect(await kilometers(page)).toBeGreaterThan(0);
		});

		await test.step('Use map center keeps adding points until the measurement is finished', async () => {
			await expect(markCenter(page)).not.toHaveAttribute('aria-disabled', 'true');
			await markCenter(page).focus();
			await page.keyboard.press('Enter');

			await expect(segments(page)).toHaveText('2 segments');
		});

		await test.step('Clear keeps focus, and Escape leaves the mode', async () => {
			await clear(page).focus();
			await page.keyboard.press('Enter');
			await expect(card(page)).toContainText('Select the first point');
			await expect(clear(page)).toBeFocused();

			await page.keyboard.press('Escape');
			await expect(card(page)).toHaveCount(0);
			await expect(measure(page)).toBeFocused();
		});
	});

	test('keeps the card clear of the controls when the help is open', async ({ page, probe }) => {
		await open(page, probe, MONT_BLANC);
		await measure(page).click();
		await expect(card(page)).toBeVisible();

		await region(page).getByRole('button', { name: 'How to navigate' }).click();
		await expect(card(page)).toBeHidden();
		await expect(page.getByRole('dialog', { name: 'How to navigate' })).toContainText(
			'Measure distance'
		);

		await page.keyboard.press('Escape');
		await expect(card(page)).toBeVisible();
	});
});

test.describe('@webgl @lifecycle topographic multi-segment measurement', () => {
	const inspect = (page: Page) => region(page).getByRole('button', { name: 'Point info' });
	const coordinatesCard = (page: Page) => region(page).getByRole('group', { name: 'Point info' });
	const announcement = (page: Page) => region(page).getByRole('status').filter({ hasText: /\S/ });

	interface Trace {
		points: Point[];
		legs: [Point, Point][];
	}

	/** A zigzag across the map, away from the card and the controls, each leg well apart from the next. */
	async function zigzag(page: Page): Promise<Trace> {
		const middle = await middleOf(page);
		const points = [
			{ x: middle.x - 180, y: middle.y + 90 },
			{ x: middle.x - 60, y: middle.y + 30 },
			{ x: middle.x + 60, y: middle.y + 110 },
			{ x: middle.x + 180, y: middle.y + 50 }
		];

		return {
			points,
			legs: points.slice(1).map((point, index) => [points[index]!, point] as [Point, Point])
		};
	}

	const midpoint = ([from, to]: [Point, Point]): Point => ({
		x: (from.x + to.x) / 2,
		y: (from.y + to.y) / 2
	});

	async function placeAll(page: Page, points: Point[]) {
		for (const point of points) {
			await page.mouse.click(point.x, point.y);
		}
	}

	test('traces a path of several points, totals every leg and draws the whole polyline', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();

		await test.step('each point adds a segment and the card keeps counting', async () => {
			await page.mouse.click(points[0]!.x, points[0]!.y);
			await expect(prompt(page)).toContainText('Select the next point to extend the path');
			await expect(segments(page)).toHaveCount(0);

			await page.mouse.click(points[1]!.x, points[1]!.y);
			await expect(segments(page)).toHaveText('1 segment');
			await page.mouse.click(points[2]!.x, points[2]!.y);
			await expect(segments(page)).toHaveText('2 segments');
			await page.mouse.click(points[3]!.x, points[3]!.y);
			await expect(segments(page)).toHaveText('3 segments');
			await expect(card(page)).toContainText('Total distance');
		});

		await test.step('the total is the sum of the legs, not the way from the first point to the last', async () => {
			const perPixel = (await metersPerPixel(page, MONT_BLANC.coordinates.latitude)) / 1000;
			const walked = legs.reduce(
				(sum, [from, to]) => sum + Math.hypot(to.x - from.x, to.y - from.y),
				0
			);
			const direct = Math.hypot(points[3]!.x - points[0]!.x, points[3]!.y - points[0]!.y);

			const total = await kilometers(page);

			expect(total).toBeGreaterThan(walked * perPixel * 0.98);
			expect(total).toBeLessThan(walked * perPixel * 1.02);
			expect(total).toBeGreaterThan(direct * perPixel * 1.1);
		});

		await test.step('every leg is drawn, the ends full size and the points between them smaller', async () => {
			for (const leg of legs) {
				await lineShownAt(page, midpoint(leg), true);
			}
			for (const point of points) {
				await endpointShownAt(page, point, true);
			}
		});

		await test.step('it does not finish by itself, and the card still takes points', async () => {
			await expect(finish(page)).toBeVisible();
			await expect(newMeasurement(page)).toHaveCount(0);
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
		});
	});

	test('Undo takes back the last point, its leg and its share of the total, down to none', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);
		await expect(segments(page)).toHaveText('3 segments');
		const totals = [await kilometers(page)];

		await test.step('one point back: the last leg, its end and the total go', async () => {
			await undo(page).click();

			await expect(segments(page)).toHaveText('2 segments');
			totals.push(await kilometers(page));
			expect(totals[1]).toBeLessThan(totals[0]!);
			await lineShownAt(page, midpoint(legs[2]!), false);
			await endpointShownAt(page, points[3]!, false);
			await lineShownAt(page, midpoint(legs[1]!), true);
			await endpointShownAt(page, points[2]!, true);
		});

		await test.step('adding the point again brings the total back', async () => {
			await page.mouse.click(points[3]!.x, points[3]!.y);

			await expect(segments(page)).toHaveText('3 segments');
			expect(await kilometers(page)).toBeCloseTo(totals[0]!, 1);
		});

		await test.step('undoing down to the first point leaves it alone, then none', async () => {
			await undo(page).click();
			await undo(page).click();
			await undo(page).click();
			await expect(segments(page)).toHaveCount(0);
			await expect(prompt(page)).toContainText('Select the next point to extend the path');
			await endpointShownAt(page, points[0]!, true);
			await lineShownAt(page, midpoint(legs[0]!), false);

			await undo(page).click();

			await expect(prompt(page)).toContainText('Select the first point');
			await endpointShownAt(page, points[0]!, false);
			await expect(undo(page)).toHaveAttribute('aria-disabled', 'true');
			await expect(finish(page)).toHaveAttribute('aria-disabled', 'true');
			await expect(clear(page)).toHaveAttribute('aria-disabled', 'true');
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
		});

		await test.step('a path can be started again straight away', async () => {
			await placeAll(page, points.slice(0, 2));

			await expect(segments(page)).toHaveText('1 segment');
		});
	});

	test('the preview runs from the latest point, and only from it', async ({ page, probe }) => {
		await open(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		const a = { x: middle.x - 150, y: middle.y + 60 };
		const b = { x: middle.x - 50, y: middle.y + 60 };
		const c = { x: middle.x + 50, y: middle.y + 60 };
		const pointer = { x: middle.x + 50, y: middle.y + 150 };
		await measure(page).click();
		await placeAll(page, [a, b, c]);

		await page.mouse.move(pointer.x, pointer.y, { steps: 6 });

		await previewEndAt(page, pointer, true);
		await dashedAlong(page, c, pointer, true);
		await dashedAlong(page, a, pointer, false);
		await dashedAlong(page, b, pointer, false);

		await test.step('adding the point moves where the preview starts from', async () => {
			await page.mouse.click(pointer.x, pointer.y);
			const next = { x: pointer.x + 120, y: pointer.y - 20 };
			await page.mouse.move(next.x, next.y, { steps: 6 });

			await previewEndAt(page, next, true);
			await dashedAlong(page, pointer, next, true);
			await dashedAlong(page, c, next, false);
		});

		await test.step('Undo moves it back to the point before', async () => {
			await undo(page).click();
			const next = { x: c.x + 120, y: c.y + 30 };
			await page.mouse.move(next.x, next.y, { steps: 6 });

			await previewEndAt(page, next, true);
			await dashedAlong(page, c, next, true);
		});
	});

	test('Finish keeps the result on the map, stops taking points and offers a new measurement', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);
		await expect(segments(page)).toHaveText('3 segments');
		const result = await card(page).locator('[data-measurement-figure]').textContent();

		await test.step('the card keeps the total and its segments and swaps its actions', async () => {
			await finish(page).click();

			await expect(card(page).locator('[data-measurement-figure]')).toHaveText(result!);
			await expect(segments(page)).toHaveText('3 segments');
			await expect(card(page).getByRole('button')).toHaveText(['New measurement', 'Done']);
			await expect(card(page)).toBeFocused();
			await expect(announcement(page)).toContainText(
				/Measurement finished\. Total distance: .+, 3 segments/
			);
		});

		await test.step('the polyline and its points stay, and the preview and the crosshair go', async () => {
			await page.mouse.move(points[3]!.x + 60, points[3]!.y + 10, { steps: 4 });
			for (const leg of legs) {
				await lineShownAt(page, midpoint(leg), true);
			}
			for (const point of points) {
				await endpointShownAt(page, point, true);
			}
			await previewEndAt(page, { x: points[3]!.x + 60, y: points[3]!.y + 10 }, false);
			await dashedAlong(page, points[3]!, { x: points[3]!.x + 60, y: points[3]!.y + 10 }, false);
		});

		await test.step('a click on the map neither adds a point nor changes the result', async () => {
			const middle = await middleOf(page);
			// Below the path and clear of the card, which sits at the top of the map.
			const bare = { x: middle.x + 20, y: middle.y + 175 };
			await page.mouse.click(bare.x, bare.y);
			await framesPass(page);

			await expect(segments(page)).toHaveText('3 segments');
			await expect(card(page).locator('[data-measurement-figure]')).toHaveText(result!);
			await endpointShownAt(page, bare, false);
		});

		await test.step('the result survives a pan, which is not a click either', async () => {
			const middle = await middleOf(page);
			await drag(page, { x: middle.x, y: middle.y + 20 }, { x: middle.x - 40, y: middle.y + 20 });

			await expect(card(page).locator('[data-measurement-figure]')).toHaveText(result!);
			await endpointShownAt(page, { x: points[3]!.x - 40, y: points[3]!.y }, true);
		});

		await test.step('a new measurement clears it, asks for a first point and takes the focus', async () => {
			await newMeasurement(page).click();

			await expect(prompt(page)).toContainText('Select the first point');
			await expect(markCenter(page)).toBeFocused();
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
			await endpointShownAt(page, { x: points[3]!.x - 40, y: points[3]!.y }, false);
			await lineShownAt(page, { x: midpoint(legs[0]!).x - 40, y: midpoint(legs[0]!).y }, false);
			await page.mouse.click(points[0]!.x, points[0]!.y);
			await expect(prompt(page)).toContainText('Select the next point');
		});
	});

	test('Done leaves a finished path and takes everything of it away', async ({ page, probe }) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);
		await finish(page).click();
		await lineShownAt(page, midpoint(legs[1]!), true);

		await done(page).click();

		await expect(card(page)).toHaveCount(0);
		await expect(measure(page)).toBeFocused();
		await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
		for (const leg of legs) {
			await lineShownAt(page, midpoint(leg), false);
		}
		await endpointShownAt(page, points[2]!, false);
	});

	test('Clear forgets a long path and keeps measuring', async ({ page, probe }) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);

		await clear(page).click();

		await expect(prompt(page)).toContainText('Select the first point');
		await expect(measure(page)).toHaveAttribute('aria-pressed', 'true');
		for (const leg of legs) {
			await lineShownAt(page, midpoint(leg), false);
		}
		await endpointShownAt(page, points[1]!, false);
		await placeAll(page, [points[0]!]);
		await expect(prompt(page)).toContainText('Select the next point');
	});

	test('rewords the total of a path when the units change, and nothing else', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);
		await expect(segments(page)).toHaveText('3 segments');
		const metric = await kilometers(page);

		await units(page).getByRole('button', { name: 'Imperial, feet' }).click();

		expect(['ft', 'mi']).toContain((await figure(page)).unit);
		expect(Math.abs((await kilometers(page)) - metric) / metric).toBeLessThan(0.01);
		await expect(segments(page)).toHaveText('3 segments');
		for (const leg of legs) {
			await lineShownAt(page, midpoint(leg), true);
		}

		await units(page).getByRole('button', { name: 'Metric, meters' }).click();
		expect(await kilometers(page)).toBeCloseTo(metric, 5);
	});

	test('measures a path along the shortest way across the antimeridian', async ({
		page,
		probe
	}) => {
		await open(page, probe, TAVEUNI);
		const middle = await middleOf(page);
		const points = [
			{ x: middle.x - 140, y: middle.y + 60 },
			{ x: middle.x + 20, y: middle.y + 100 },
			{ x: middle.x + 200, y: middle.y + 60 }
		];
		await measure(page).click();

		await placeAll(page, points);

		await expect(segments(page)).toHaveText('2 segments');
		const total = await kilometers(page);
		expect(total).toBeGreaterThan(5);
		expect(total).toBeLessThan(40);
		await lineShownAt(page, midpoint([points[0]!, points[1]!]), true);
		await lineShownAt(page, midpoint([points[1]!, points[2]!]), true);
	});

	test('can be built, undone, finished and restarted from the keyboard alone', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		await measure(page).focus();
		await page.keyboard.press('Enter');
		await expect(markCenter(page)).toBeFocused();

		await test.step('Use map center takes a point each time the map has been moved', async () => {
			await page.keyboard.press('Enter');
			await expect(prompt(page)).toContainText('Select the next point to extend the path');

			for (const count of ['1 segment', '2 segments']) {
				await mapCanvas(page).focus();
				for (let press = 0; press < 3; press += 1) {
					await page.keyboard.press('ArrowRight');
				}
				await summitSettled(page);
				await markCenter(page).focus();
				await page.keyboard.press('Enter');

				await expect(segments(page)).toHaveText(count);
			}
			await expect(announcement(page)).toContainText(/Total distance: .+, 2 segments/);
		});

		await test.step('Undo and Finish are buttons in the tab order, reached and pressed from the keyboard', async () => {
			await undo(page).focus();
			await page.keyboard.press('Enter');
			await expect(segments(page)).toHaveText('1 segment');
			await expect(undo(page)).toBeFocused();

			await markCenter(page).focus();
			await page.keyboard.press('Enter');
			await expect(segments(page)).toHaveText('2 segments');
			await page.keyboard.press('Tab');
			await expect(undo(page)).toBeFocused();
			await page.keyboard.press('Tab');
			await expect(finish(page)).toBeFocused();
			await page.keyboard.press('Enter');
		});

		await test.step('after Finish the focus rests on the card, so a held key cannot repeat onto a button', async () => {
			await expect(card(page)).toBeFocused();
			await expect(card(page).getByRole('button')).toHaveText(['New measurement', 'Done']);

			await page.keyboard.press('Tab');
			await expect(newMeasurement(page)).toBeFocused();
		});

		await test.step('a new measurement puts the focus on Use map center again', async () => {
			await page.keyboard.press('Enter');

			await expect(prompt(page)).toContainText('Select the first point');
			await expect(markCenter(page)).toBeFocused();
		});

		await test.step('Escape leaves the mode from anywhere in the card', async () => {
			await undo(page).focus();
			await page.keyboard.press('Escape');

			await expect(card(page)).toHaveCount(0);
			await expect(measure(page)).toBeFocused();
		});
	});

	test('switching to Point info takes the whole path away, and back leaves it empty', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const { points, legs } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);
		await expect(segments(page)).toHaveText('3 segments');

		await test.step('Point info ends the measurement, its geometry and its card', async () => {
			await inspect(page).click();

			await expect(card(page)).toHaveCount(0);
			await expect(measure(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(inspect(page)).toHaveAttribute('aria-pressed', 'true');
			await expect(coordinatesCard(page)).toBeVisible();
			for (const leg of legs) {
				await lineShownAt(page, midpoint(leg), false);
			}
			await endpointShownAt(page, points[1]!, false);
		});

		await test.step('a click now selects coordinates and adds no point', async () => {
			await page.mouse.click(points[2]!.x, points[2]!.y);

			await expect(coordinatesCard(page).locator('dd')).toHaveCount(2);
			await expect(card(page)).toHaveCount(0);
			await lineShownAt(page, midpoint(legs[1]!), false);
		});

		await test.step('Measure distance starts from nothing and takes the coordinates away', async () => {
			await measure(page).click();

			await expect(coordinatesCard(page)).toHaveCount(0);
			await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
			await expect(prompt(page)).toContainText('Select the first point');
			await page.mouse.click(points[0]!.x, points[0]!.y);
			await page.mouse.click(points[1]!.x, points[1]!.y);
			await expect(segments(page)).toHaveText('1 segment');
			await expect(coordinatesCard(page)).toHaveCount(0);
		});

		await test.step('a finished path is taken away just the same', async () => {
			await finish(page).click();
			await lineShownAt(page, midpoint(legs[0]!), true);

			await inspect(page).click();

			await expect(card(page)).toHaveCount(0);
			await lineShownAt(page, midpoint(legs[0]!), false);
		});
	});

	test('Return to the summit and View surroundings leave every point alone', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const { points } = await zigzag(page);
		await measure(page).click();
		await placeAll(page, points);
		const result = await card(page).textContent();

		await region(page).getByRole('button', { name: 'View surroundings' }).click();
		await region(page).getByRole('button', { name: 'Return to the summit' }).click();

		await expect(card(page)).toHaveText(result!);
		await expect(segments(page)).toHaveText('3 segments');
	});
});

test.describe('@webgl @lifecycle topographic measurement preview', () => {
	test('follows the pointer from the last point, and goes with Finish, a new measurement and Done', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		const a = { x: middle.x - 90, y: middle.y + 60 };
		const near = { x: middle.x + 40, y: middle.y + 40 };
		const far = { x: middle.x + 120, y: middle.y + 150 };

		await test.step('there is none while the mode is off, or before the first point', async () => {
			await page.mouse.move(near.x, near.y);
			await previewEndAt(page, near, false);

			await measure(page).click();
			await page.mouse.move(near.x, near.y);
			await previewEndAt(page, near, false);
		});

		await test.step('after the first point a dashed line and an end follow the pointer', async () => {
			await page.mouse.click(a.x, a.y);
			await page.mouse.move(near.x, near.y, { steps: 4 });

			await previewEndAt(page, near, true);
			await dashedAlong(page, a, near, true);
			await endpointShownAt(page, a, true);
			await expect(card(page)).toContainText('Select the next point');
		});

		await test.step('moving the pointer moves the end, and leaves nothing of the old line', async () => {
			await page.mouse.move(far.x, far.y, { steps: 6 });

			await previewEndAt(page, far, true);
			await previewEndAt(page, near, false);
			await dashedAlong(page, a, far, true);
			await dashedAlong(page, { x: far.x, y: far.y }, near, false);
		});

		await test.step('it is hidden over the map’s controls and back when the pointer returns', async () => {
			await region(page).getByRole('button', { name: 'Zoom out on the map' }).hover();
			await previewEndAt(page, far, false);

			await page.mouse.move(near.x, near.y);
			await previewEndAt(page, near, true);
		});

		await test.step('a drag is not a second point, and the preview keeps following', async () => {
			await drag(page, near, { x: near.x + 60, y: near.y - 30 });

			await expect(card(page)).toContainText('Select the next point');
			await previewEndAt(page, { x: near.x + 60, y: near.y - 30 }, true);
		});

		await test.step('zooming under a resting pointer keeps the end under it and moves the first point', async () => {
			const pointer = { x: near.x + 60, y: near.y - 30 };
			await mapCanvas(page).focus();
			await page.keyboard.press('Equal');
			await summitSettled(page);
			// The drag before this carried the first point by (60, -30); the zoom is about the middle.
			const dragged = { x: a.x + 60, y: a.y - 30 };
			const zoomed = {
				x: middle.x + (dragged.x - middle.x) * 2,
				y: middle.y + (dragged.y - middle.y) * 2
			};

			await endpointShownAt(page, zoomed, true);
			await previewEndAt(page, pointer, true);
			await dashedAlong(page, zoomed, pointer, true);
		});

		await test.step('the second point keeps the preview, now from the second point', async () => {
			const b = { x: middle.x + 200, y: middle.y + 120 };
			await page.mouse.click(b.x, b.y);
			await expect(card(page)).toContainText('Total distance');
			const elsewhere = { x: middle.x + 90, y: middle.y + 10 };
			await page.mouse.move(elsewhere.x, elsewhere.y, { steps: 4 });

			await previewEndAt(page, elsewhere, true);
			await dashedAlong(page, b, elsewhere, true);
		});

		await test.step('Finish takes the preview away, and a moving pointer draws none', async () => {
			await finish(page).click();
			const elsewhere = { x: middle.x + 90, y: middle.y + 10 };
			await page.mouse.move(elsewhere.x + 30, elsewhere.y + 10, { steps: 4 });

			await previewEndAt(page, { x: elsewhere.x + 30, y: elsewhere.y + 10 }, false);
			await previewEndAt(page, elsewhere, false);
		});

		await test.step('a new measurement starts again with none, and Done leaves with none', async () => {
			await newMeasurement(page).click();
			await page.mouse.move(near.x, near.y);
			await previewEndAt(page, near, false);

			await page.mouse.click(a.x, a.y);
			await page.mouse.move(near.x, near.y, { steps: 4 });
			await previewEndAt(page, near, true);

			await done(page).click();
			await page.mouse.move(near.x, near.y);
			await previewEndAt(page, near, false);
			await dashedAlong(page, a, near, false);
		});
	});

	test('follows the map center while the keyboard positions the second point', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		const middle = await middleOf(page);
		await measure(page).focus();
		await page.keyboard.press('Enter');
		await page.keyboard.press('Enter');
		await expect(card(page)).toContainText('Select the next point');

		await mapCanvas(page).focus();
		await page.keyboard.press('ArrowRight');
		await summitSettled(page);
		const moved = { x: middle.x - 100, y: middle.y };

		// The first point lies under the summit's own marker here, so only its line is looked for.
		await dashedAlong(page, moved, middle, true);

		await page.keyboard.press('Enter');
		await expect(card(page)).toContainText('Total distance');
		await page.keyboard.press('Tab');
		await clear(page).focus();
		await page.keyboard.press('Enter');
		await expect(card(page)).toContainText('Select the first point');
		await dashedAlong(page, moved, middle, false);
	});

	test('a pointer far across the antimeridian draws one short line, not one round the world', async ({
		page,
		probe
	}) => {
		await open(page, probe, TAVEUNI);
		const middle = await middleOf(page);
		const a = { x: middle.x - 100, y: middle.y + 60 };
		const east = { x: middle.x + 220, y: middle.y + 60 };
		await measure(page).click();
		await page.mouse.click(a.x, a.y);

		await page.mouse.move(east.x, east.y, { steps: 6 });

		await previewEndAt(page, east, true);
		await dashedAlong(page, a, east, true);
		await dashedAlong(page, { x: a.x, y: a.y }, { x: a.x - 100, y: a.y }, false);

		await page.mouse.click(east.x, east.y);
		await expect(card(page)).toContainText('Total distance');
		const result = await kilometers(page);
		expect(result).toBeGreaterThan(5);
		expect(result).toBeLessThan(20);
	});
});

interface Box {
	name: string;
	left: number;
	top: number;
	right: number;
	bottom: number;
}

async function boxes(locator: Locator, name: string): Promise<Box[]> {
	const found: Box[] = [];
	for (const element of await locator.all()) {
		const box = await element.boundingBox();
		if (box && box.width > 0 && box.height > 0 && (await element.isVisible())) {
			found.push({
				name,
				left: box.x,
				top: box.y,
				right: box.x + box.width,
				bottom: box.y + box.height
			});
		}
	}

	return found;
}

const overlap = (a: Box, b: Box) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

test.describe('@webgl @lifecycle topographic measurement layout', () => {
	const VIEWPORTS = [
		{ name: '320 px', width: 320, height: 700 },
		{ name: '390 px', width: 390, height: 700 },
		{ name: 'mobile landscape', width: 740, height: 360 }
	];
	test.use({ hasTouch: true, isMobile: true });

	for (const viewport of VIEWPORTS) {
		test(`keeps the card clear of every control as the path grows and finishes at ${viewport.name}`, async ({
			page,
			probe
		}) => {
			test.setTimeout(120_000);
			await page.setViewportSize({ width: viewport.width, height: viewport.height });
			await open(page, probe, CERRO_TORRE, { stageReady: false });
			await unfoldControls(page);
			await measure(page).click();
			await expect(card(page)).toBeVisible();

			const check = async (state: string) => {
				const cardBox = (await boxes(card(page), 'card'))[0]!;
				const frame = await frameOf(page);
				expect(cardBox.left, `${state}: inside the map`).toBeGreaterThanOrEqual(frame.x);
				expect(cardBox.right, `${state}: inside the map`).toBeLessThanOrEqual(
					frame.x + frame.width
				);

				const others = [
					...(await boxes(
						region(page).locator('button:not([data-measurement-panel] button)'),
						'button'
					)),
					...(await boxes(page.getByRole('group', { name: 'Stage view' }), 'stage switch')),
					...(await boxes(region(page).locator('.maplibregl-ctrl-attrib'), 'credit')),
					...(await boxes(region(page).locator('.maplibregl-ctrl-scale'), 'scale')),
					...(await boxes(
						region(page).locator('.maplibregl-ctrl-bottom-left > .maplibregl-ctrl'),
						'corner'
					))
				];
				for (const other of others) {
					expect(overlap(cardBox, other), `${state}: card and ${other.name}`).toBe(false);
				}
				for (const button of await boxes(card(page).getByRole('button'), 'card button')) {
					expect(
						button.right - button.left,
						`${state}: wide enough to press`
					).toBeGreaterThanOrEqual(40);
					expect(
						button.bottom - button.top,
						`${state}: tall enough to press`
					).toBeGreaterThanOrEqual(43);
				}
			};

			await check('awaiting the first point');
			const middle = await middleOf(page);
			// Where the map is bare and on screen. Upright, that is below the card, which on a phone keeps
			// to the navigation column's side and can reach the middle. In landscape the page is taller
			// than the screen and the card is centered and wide, so it is the strip to its left.
			const frame = await frameOf(page);
			const cardBox = (await boxes(card(page), 'card'))[0]!;
			const landscape = viewport.width > viewport.height;
			const below = Math.max(middle.y + 45, cardBox.bottom + 20);
			const [first, second, third] = landscape
				? [85, 115, 145].map((x) => ({ x, y: frame.y + 90 }))
				: [
						{ x: middle.x - 40, y: below },
						{ x: middle.x + 40, y: below },
						// Far from the second, or a quick pair reads as a double tap and places one point.
						{ x: middle.x - 40, y: below + 24 }
					];
			await page.touchscreen.tap(first!.x, first!.y);
			await check('with one point');
			await page.touchscreen.tap(second!.x, second!.y);
			await expect(card(page)).toContainText('Total distance');
			await check('with a first leg');
			await page.touchscreen.tap(third!.x, third!.y);
			await expect(segments(page)).toHaveText('2 segments');
			await check('with a path');

			const finishBox = (await boxes(finish(page), 'finish'))[0]!;
			await finish(page).tap();
			await expect(newMeasurement(page)).toBeVisible();
			await check('finished');
			// A second tap where Finish was must not land on a button that discards the result.
			const where = {
				x: (finishBox.left + finishBox.right) / 2,
				y: (finishBox.top + finishBox.bottom) / 2
			};
			for (const button of await boxes(card(page).getByRole('button'), 'card button')) {
				expect(
					where.x >= button.left &&
						where.x <= button.right &&
						where.y >= button.top &&
						where.y <= button.bottom,
					`finished: ${button.name} is under where Finish was`
				).toBe(false);
			}
		});
	}
});

test.describe('@webgl @lifecycle topographic measurement on touch screens', () => {
	test.use({ hasTouch: true, isMobile: true });

	/** Fingers as `Input.dispatchTouchEvent` takes them, moved in ten steps and then lifted. */
	async function gesture(page: Page, fingers: { from: Point; to: Point }[]) {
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

	const summitX = async (page: Page) => {
		const box = (await region(page)
			.getByRole('img', { name: /summit/ })
			.boundingBox())!;

		return box.x + box.width / 2;
	};

	test('a deliberate tap places a point; scrolling, dragging and pinching never do', async ({
		page,
		probe
	}) => {
		test.setTimeout(150_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await measure(page).click();
		await expect(card(page)).toContainText('Select the first point');
		const frame = await frameOf(page);
		const at = { x: frame.x + frame.width * 0.5, y: frame.y + frame.height * 0.6 };
		const opening = await summitX(page);
		const promptText = () => prompt(page);

		await test.step('a one-finger swipe scrolls the page and places nothing', async () => {
			const before = await page.evaluate(() => window.scrollY);
			await gesture(page, [{ from: at, to: { x: at.x, y: at.y - 160 } }]);

			await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before);
			await expect(promptText()).toContainText('Select the first point');
			await page.evaluate(() => window.scrollTo(0, 0));
		});

		await test.step('a two-finger drag moves the map and places nothing', async () => {
			const from = await frameOf(page);
			const start = { x: from.x + from.width * 0.6, y: from.y + from.height * 0.6 };
			await gesture(page, [
				{ from: start, to: { x: start.x - 90, y: start.y } },
				{ from: { x: start.x + 40, y: start.y }, to: { x: start.x - 50, y: start.y } }
			]);

			await expect.poll(async () => (await summitX(page)) - opening).toBeLessThan(-40);
			await expect(promptText()).toContainText('Select the first point');
		});

		await test.step('a pinch zooms the map and places nothing', async () => {
			const from = await frameOf(page);
			const start = { x: from.x + from.width * 0.5, y: from.y + from.height * 0.6 };
			await gesture(page, [
				{ from: { x: start.x - 20, y: start.y }, to: { x: start.x - 90, y: start.y } },
				{ from: { x: start.x + 20, y: start.y }, to: { x: start.x + 90, y: start.y } }
			]);

			await expect(promptText()).toContainText('Select the first point');
		});

		await test.step('a tap places the first point, then the second', async () => {
			const from = await frameOf(page);
			const first = { x: from.x + from.width * 0.35, y: from.y + from.height * 0.65 };
			const second = { x: from.x + from.width * 0.7, y: from.y + from.height * 0.65 };
			await page.touchscreen.tap(first.x, first.y);
			await expect(promptText()).toContainText('Select the next point');

			await page.touchscreen.tap(second.x, second.y);
			await expect(card(page)).toContainText('Total distance');
			await lineShownAt(page, { x: (first.x + second.x) / 2, y: first.y }, true);
		});

		await test.step('a further tap extends the path rather than overwriting it', async () => {
			const before = await kilometers(page);
			const from = await frameOf(page);
			await page.touchscreen.tap(from.x + from.width * 0.5, from.y + from.height * 0.8);

			await expect(segments(page)).toHaveText('2 segments');
			expect(await kilometers(page)).toBeGreaterThan(before);
		});
	});

	test('moving fingers draw no preview and place nothing', async ({ page, probe }) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await measure(page).click();
		const frame = await frameOf(page);
		const a = { x: frame.x + frame.width * 0.3, y: frame.y + frame.height * 0.7 };
		await page.touchscreen.tap(a.x, a.y);
		await expect(prompt(page)).toContainText('Select the next point');
		const opening = await summitX(page);

		const end = { x: a.x + 20, y: a.y - 90 };
		await gesture(page, [
			{ from: { x: a.x + 80, y: a.y }, to: { x: end.x, y: end.y } },
			{ from: { x: a.x + 120, y: a.y }, to: { x: end.x + 40, y: end.y } }
		]);
		await expect.poll(async () => Math.abs((await summitX(page)) - opening)).toBeGreaterThan(20);
		await framesPass(page);

		const centre = await middleOf(page);
		await dashedAlong(page, { x: a.x - (opening - (await summitX(page))), y: a.y }, centre, false);
		await dashedAlong(page, a, end, false);
		await expect(prompt(page)).toContainText('Select the next point');
	});

	test('one-finger map mode drags without placing, and still takes a tap', async ({
		page,
		probe
	}) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await measure(page).click();
		await unfoldControls(page);
		await region(page).getByRole('button', { name: 'Move the map with one finger' }).click();
		const frame = await frameOf(page);
		const start = { x: frame.x + frame.width * 0.7, y: frame.y + frame.height * 0.6 };
		const opening = await summitX(page);

		await gesture(page, [{ from: start, to: { x: start.x - 120, y: start.y } }]);

		await expect.poll(async () => (await summitX(page)) - opening).toBeLessThan(-60);
		await expect(prompt(page)).toContainText('Select the first point');

		await page.touchscreen.tap(frame.x + frame.width * 0.4, frame.y + frame.height * 0.7);
		await expect(prompt(page)).toContainText('Select the next point');
		await unfoldControls(page);
		await expect(
			region(page).getByRole('button', { name: 'Scroll the page with one finger' })
		).toBeVisible();
	});

	test('a double tap zooms the map and places at most one point', async ({ page, probe }) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width: 390, height: 844 });
		await open(page, probe, CERRO_TORRE, { stageReady: false });
		await unfoldControls(page);
		await measure(page).click();
		const frame = await frameOf(page);
		const at = { x: frame.x + frame.width * 0.3, y: frame.y + frame.height * 0.7 };
		const opening = await summitX(page);

		// Two taps a tenth of a second apart: the browser reads one double tap. The events carry their
		// own times, as a slow runner can take longer than a double tap allows to answer each one.
		const cdp = await page.context().newCDPSession(page);
		const start = Date.now() / 1000;
		for (let tap = 0; tap < 2; tap += 1) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchStart',
				touchPoints: [{ x: at.x, y: at.y, id: 1 }],
				timestamp: start + tap * 0.1
			});
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchEnd',
				touchPoints: [],
				timestamp: start + tap * 0.1 + 0.05
			});
		}
		await cdp.detach();

		await expect(prompt(page)).toContainText('Select the next point');
		await expect.poll(async () => Math.abs((await summitX(page)) - opening)).toBeGreaterThan(20);
	});
});

test.describe('@webgl @lifecycle @live topographic measurement on the published style', () => {
	test('measures over the real Hiking style, with its credit and legend intact', async ({
		page,
		probe,
		request
	}) => {
		test.setTimeout(180_000);
		const reachable = await request
			.get(STYLE_URL, { timeout: 8_000 })
			.then((response) => response.ok())
			.catch(() => false);
		test.skip(!reachable, 'the Maptoolkit style cannot be reached from here');

		// The map's own hosts are real in this test; everything else stays mocked.
		await page.route(
			(url) => /(^|\.)(maptoolkit\.org|mapterhorn\.com)$/.test(url.hostname),
			(route) => route.continue()
		);
		probe.tolerate({
			requests: /(maptoolkit\.org|mapterhorn\.com)/,
			errors: /Failed to load resource|AJAXError|Failed to fetch/
		});
		await page.setViewportSize(DESKTOP);
		await open(page, probe, MONT_BLANC, { style: undefined });
		const middle = await middleOf(page);
		const credit = region(page).locator('.maplibregl-ctrl-attrib');
		await expect(credit).toContainText('Mapterhorn');
		const creditBefore = await credit.innerHTML();
		const controlsBefore = await region(page).locator('.maplibregl-ctrl').count();

		await measure(page).click();
		await page.mouse.click(middle.x - 160, middle.y + 60);
		await page.mouse.click(middle.x + 160, middle.y + 60);

		await expect(card(page)).toContainText('Total distance');
		expect(await kilometers(page)).toBeGreaterThan(0.5);
		expect(await credit.innerHTML()).toBe(creditBefore);
		expect(await region(page).locator('.maplibregl-ctrl').count()).toBe(controlsBefore);
		await region(page).getByRole('button', { name: 'Show or hide the legend' }).click();
		await expect(region(page).locator('.maplibre-legend-control-panel')).toBeVisible();
		await expect(region(page).locator('.maplibre-legend-control-panel')).not.toContainText(
			/sp-measurement/
		);
	});
});
