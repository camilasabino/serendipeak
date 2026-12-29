import type { Page } from '@playwright/test';
import { resetStub, useScenario } from '../ssr/support';
import { chooseCountry, list, openFilters, popup } from './support/atlasList';
import {
	atlasMap,
	atlasMapReady,
	dragMap,
	drawnSlugs,
	expectUnmoved,
	globeButton,
	inside,
	mapScale,
	mapSettled,
	markAt,
	markFromMiddle,
	markOf,
	marks,
	openAtlasTopo,
	preview,
	stubAtlasStyle,
	topoButton
} from './support/atlasTopo';
import {
	ACONCAGUA,
	BARE_PEAK,
	DESKTOP,
	OLYMPUS,
	atlasLayer,
	cameraAtRest,
	expect,
	expectCanonicalPose,
	expectReadyStage,
	globePosition,
	test,
	unfoldControls
} from './support/stage';
import { STYLE_URL } from './support/topoMap';

// The `regions` scenario serves eight mountains; the three fixtures among them have pages.
const ALL = [
	ACONCAGUA.slug,
	'almost-six',
	BARE_PEAK.slug,
	'fitz-roy',
	'mont-blanc',
	'mount-everest',
	OLYMPUS.slug,
	'six-thousand'
].sort();
const IN_CHILE = ['almost-six', 'fitz-roy', 'six-thousand'];

const mountainMap = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
const row = (page: Page, name: RegExp) => list(page).getByRole('link', { name });
const continent = (page: Page, name: string) =>
	list(page).getByRole('button', { name: new RegExp(`^${name}\\s*\\d`) });
const headerAtlas = (page: Page) =>
	page.getByRole('banner').getByRole('link', { name: 'Atlas', exact: true });
const mapCanvases = (page: Page) => page.locator('.maplibregl-canvas');

async function sortHighestFirst(page: Page) {
	await openFilters(page);
	await list(page).getByRole('button', { name: /^Sort/ }).click();
	await popup(page).getByRole('option', { name: 'Highest first' }).click();
}

async function checkBand(page: Page, name: RegExp) {
	await openFilters(page);
	const elevation = list(page).getByRole('button', { name: /^Elevation/ });
	if ((await elevation.getAttribute('aria-expanded')) !== 'true') {
		await elevation.click();
	}
	await list(page).getByRole('checkbox', { name }).check();
	await page.keyboard.press('Escape');
}

async function pressMark(page: Page, slug: string) {
	const { x, y } = await markAt(page, slug);
	await page.mouse.click(x, y);
}

test.beforeEach(async ({ page, request }) => {
	await page.setViewportSize(DESKTOP);
	await useScenario(request, 'regions');
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

// Reduced motion keeps the globe still and cuts the map's flights to jumps.
test.describe('atlas topographic map', () => {
	test.use({ reducedMotion: 'reduce' });

	test('@webgl @lifecycle opens on the globe, and builds one map over it only when asked', async ({
		page,
		probe
	}) => {
		await stubAtlasStyle(page, probe);
		await page.goto('/atlas');
		await expectReadyStage(page);
		await expect(globeButton(page)).toHaveAttribute('aria-pressed', 'true');
		await expect(mapCanvases(page)).toHaveCount(0);
		const globeContexts = await probe.contextsLive();

		await topoButton(page).click();
		await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });

		await expect.poll(() => drawnSlugs(page)).toEqual(ALL);
		await expect(mapCanvases(page)).toHaveCount(1);
		await expect(page.locator('.cesium-viewer')).toHaveCount(1);
		expect(await probe.contextsLive()).toBe(globeContexts + 1);

		await test.step('switching back and forth never leaves a second renderer', async () => {
			for (let turn = 0; turn < 3; turn += 1) {
				await globeButton(page).click();
				await expect(mapCanvases(page)).toHaveCount(0);
				await topoButton(page).click();
				await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
			}
			await expect(mapCanvases(page)).toHaveCount(1);
			await expect(page.locator('.cesium-viewer')).toHaveCount(1);
			expect(await probe.contextsLive()).toBe(globeContexts + 1);
		});

		await globeButton(page).click();
		await expect(mapCanvases(page)).toHaveCount(0);
		expect(await probe.contextsLive()).toBe(globeContexts);
	});

	test('@webgl draws the filtered set, and moves only for a new geographic choice', async ({
		page,
		probe
	}) => {
		await openAtlasTopo(page, probe);
		await mapSettled(page);
		const overview = await markFromMiddle(page, 'mount-everest');

		await test.step('sort and elevation leave the camera', async () => {
			await sortHighestFirst(page);
			await expectUnmoved(page, 'mount-everest', overview);
			await checkBand(page, /^8,000–/);
			await expect.poll(() => drawnSlugs(page)).toEqual(['mount-everest']);
			await expectUnmoved(page, 'mount-everest', overview);
			await list(page).getByRole('button', { name: 'Reset filters and sort' }).click();
			await expect.poll(() => drawnSlugs(page)).toEqual(ALL);
		});

		await test.step('a country frames its mountains', async () => {
			await chooseCountry(page, 'Chile');
			await expect.poll(() => drawnSlugs(page)).toEqual(IN_CHILE);
			await mapSettled(page);
			for (const slug of IN_CHILE) {
				await inside(markOf(page, slug), atlasMap(page));
			}
			await expect(mapScale(page)).toHaveText(/\d+\skm$/);
		});

		await test.step('a unit change rewords the scale and leaves a panned map', async () => {
			await dragMap(page, { x: 60, y: 30 });
			const panned = await markFromMiddle(page, 'fitz-roy');

			await page.getByRole('button', { name: /feet/i }).click();
			await expect(mapScale(page)).toHaveText(/mi$/);
			await expectUnmoved(page, 'fitz-roy', panned);
			await sortHighestFirst(page);
			await expectUnmoved(page, 'fitz-roy', panned);

			await page.getByRole('button', { name: 'Atlas panel' }).click();
			await expectUnmoved(page, 'fitz-roy', panned);
			await page.getByRole('button', { name: 'Atlas panel' }).click();
			await expectUnmoved(page, 'fitz-roy', panned);
		});

		await test.step('Reset frames the selection again', async () => {
			const before = await markFromMiddle(page, 'fitz-roy');
			await atlasMap(page).getByRole('button', { name: 'Reset the map view' }).click();
			await mapSettled(page);

			expect(await markFromMiddle(page, 'fitz-roy')).not.toEqual(before);
			for (const slug of IN_CHILE) {
				await inside(markOf(page, slug), atlasMap(page));
			}
		});
	});

	test('@webgl frames a continent and a range, and not a switch of level', async ({
		page,
		probe
	}) => {
		await openAtlasTopo(page, probe);
		await mapSettled(page);
		const overview = await markFromMiddle(page, 'mont-blanc');

		await continent(page, 'Europe').click();
		await mapSettled(page);
		const europe = await markFromMiddle(page, 'mont-blanc');
		expect(europe).not.toEqual(overview);

		await list(page)
			.getByRole('button', { name: /^Browse mountain ranges/ })
			.click();
		await expectUnmoved(page, 'mont-blanc', europe);

		await list(page).getByRole('button', { name: /^Alps/ }).click();
		await expect.poll(() => drawnSlugs(page)).toEqual(['mont-blanc']);
		await mapSettled(page);
		const range = await markFromMiddle(page, 'mont-blanc');
		expect(Math.abs(range.x)).toBeLessThan(2);
		await expect(markOf(page, 'mont-blanc').locator('[data-atlas-label]')).toBeVisible();
	});

	test('@webgl a press on a cluster expands it, and one on a mountain opens its map', async ({
		page,
		probe
	}) => {
		await openAtlasTopo(page, probe);
		await mapSettled(page);
		const cluster = markOf(page, 'mont-blanc').locator('[data-atlas-cluster]');
		await expect(cluster).toBeVisible();
		const size = Number(await cluster.textContent());
		expect(size).toBeGreaterThan(1);
		const scale = await mapScale(page).textContent();

		await pressMark(page, 'mont-blanc');
		await mapSettled(page);

		await expect(mapScale(page)).not.toHaveText(scale!);
		expect(await markOf(page, 'mont-blanc').getAttribute('data-atlas-mark')).toBe('mont-blanc');
		await expect(page).toHaveURL(/\/atlas$/);

		await chooseCountry(page, 'Greece');
		await expect.poll(() => drawnSlugs(page)).toEqual([OLYMPUS.slug]);
		await mapSettled(page);
		const framed = await markFromMiddle(page, OLYMPUS.slug);
		await dragMap(page, { x: 50, y: 20 });
		const left = await markFromMiddle(page, OLYMPUS.slug);
		expect(left).not.toEqual(framed);

		await pressMark(page, OLYMPUS.slug);

		await expect(page).toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
		await expect(topoButton(page)).toHaveAttribute('aria-pressed', 'true');
		await expect(mountainMap(page)).toBeVisible();
		await expect(mapCanvases(page)).toHaveCount(1);

		await test.step('back to the atlas keeps the mode, the filters and the camera', async () => {
			await page.getByRole('link', { name: 'Back to atlas' }).click();

			await expect(page).toHaveURL(/\/atlas$/);
			await expect(topoButton(page)).toHaveAttribute('aria-pressed', 'true');
			await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
			await expect(
				list(page).getByRole('button', { name: /Remove Country: Greece/ })
			).toBeVisible();
			await expect.poll(() => drawnSlugs(page)).toEqual([OLYMPUS.slug]);
			await expectUnmoved(page, OLYMPUS.slug, left);
			await expect(mapCanvases(page)).toHaveCount(1);
		});
	});

	test('@webgl asks which mountain where no zoom can tell two apart', async ({
		page,
		probe,
		request
	}) => {
		await useScenario(request, 'twins');
		await openAtlasTopo(page, probe);
		await chooseCountry(page, 'Greece');
		await expect.poll(() => drawnSlugs(page)).toEqual([OLYMPUS.slug, 'olympus-twin'].sort());
		await mapSettled(page);
		await expect(marks(page)).toHaveCount(1);
		const chooser = page.getByRole('dialog', { name: 'Which mountain?' });

		await pressMark(page, OLYMPUS.slug);
		await mapSettled(page);
		await expect(marks(page)).toHaveCount(2);
		await expect(chooser).toHaveCount(0);

		await pressMark(page, OLYMPUS.slug);
		await expect(chooser).toBeVisible();
		await expect(chooser.getByRole('link')).toHaveCount(2);
		await inside(chooser, atlasMap(page));

		await atlasMap(page).getByRole('button', { name: 'Zoom out on the map' }).click();
		await expect(chooser).toHaveCount(0);
		await atlasMap(page).getByRole('button', { name: 'Zoom in on the map' }).click();
		await mapSettled(page);
		await pressMark(page, OLYMPUS.slug);
		await chooser.getByRole('link', { name: /Mount Olympus/ }).click();

		await expect(page).toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
		await expect(mountainMap(page)).toBeVisible();
	});

	test('@webgl keeps the view the reader chose, from the atlas to a mountain and back', async ({
		page,
		probe
	}) => {
		await stubAtlasStyle(page, probe);
		await page.goto('/atlas');
		await expectReadyStage(page);

		await test.step('from the globe, a mountain opens in 3D', async () => {
			await chooseCountry(page, 'Greece');
			await row(page, /Mount Olympus/).click();
			await expect(page).toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
			await expect(page.getByRole('button', { name: '3D terrain' })).toHaveAttribute(
				'aria-pressed',
				'true'
			);
			await expect(mapCanvases(page)).toHaveCount(0);
		});

		await test.step('a map chosen on the mountain is still chosen on the atlas', async () => {
			await topoButton(page).click();
			await expect(mountainMap(page)).toBeVisible();
			await headerAtlas(page).click();

			await expect(page).toHaveURL(/\/atlas$/);
			await expect(topoButton(page)).toHaveAttribute('aria-pressed', 'true');
			await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
			await expect(mountainMap(page)).toHaveCount(0);
		});

		await test.step('a fresh visit starts on the globe again', async () => {
			await page.goto('/atlas');
			await expectReadyStage(page);
			await expect(globeButton(page)).toHaveAttribute('aria-pressed', 'true');
			await expect(mapCanvases(page)).toHaveCount(0);
		});
	});

	test('@webgl the list points at its mountain in either view, and outlasts hidden markers', async ({
		page,
		probe
	}) => {
		await openAtlasTopo(page, probe);
		await chooseCountry(page, 'Chile');
		await expect.poll(() => drawnSlugs(page)).toEqual(IN_CHILE);
		await mapSettled(page);
		const before = await markFromMiddle(page, 'fitz-roy');

		await row(page, /Fitz Roy/).hover();
		await expect(preview(page)).toBeVisible();
		await expect(preview(page)).toContainText('Fitz Roy');
		await expect(markOf(page, 'fitz-roy')).toHaveAttribute('data-emphasized', '');
		const dot = (state: string) => markOf(page, 'fitz-roy').locator(`[data-dot-state="${state}"]`);
		await expect(dot('emphasized')).toBeVisible();
		await expect(dot('rest')).toBeHidden();
		await expectUnmoved(page, 'fitz-roy', before);
		await page.mouse.move(1, 1);
		await expect(preview(page)).toBeHidden();

		await test.step('a switch of view leaves no emphasis behind', async () => {
			await row(page, /Fitz Roy/).focus();
			await expect(preview(page)).toBeVisible();
			await globeButton(page).click();
			expect((await atlasLayer(page))?.highlighted).toBeUndefined();

			await row(page, /Fitz Roy/).hover();
			await expect.poll(async () => (await atlasLayer(page))?.highlighted).toBe('fitz-roy');
			await topoButton(page).click();
			await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
			await expect(preview(page)).toBeHidden();
		});

		await test.step('hiding the markers empties the map and leaves the list', async () => {
			await atlasMap(page).getByRole('button', { name: 'Hide mountain markers' }).click();
			await expect(marks(page)).toHaveCount(0);
			await expect(row(page, /Fitz Roy/)).toBeVisible();
			await row(page, /Fitz Roy/).hover();
			await expect(preview(page)).toBeHidden();

			await globeButton(page).click();
			expect((await atlasLayer(page))?.shown ?? false).toBe(false);
		});
	});

	test('@webgl fills the screen on the same map and camera, and returns to them', async ({
		page,
		probe
	}) => {
		await openAtlasTopo(page, probe);
		await chooseCountry(page, 'Chile');
		await expect.poll(() => drawnSlugs(page)).toEqual(IN_CHILE);
		await mapSettled(page);
		const small = (await atlasMap(page).boundingBox())!;
		const framed = await markFromMiddle(page, 'fitz-roy');

		await atlasMap(page).getByRole('button', { name: 'Enter fullscreen' }).click();
		await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
		await expect
			.poll(async () => (await atlasMap(page).boundingBox())!.width)
			.toBeGreaterThan(small.width);
		await expectUnmoved(page, 'fitz-roy', framed);
		for (const slug of IN_CHILE) {
			await inside(markOf(page, slug), atlasMap(page));
		}
		await expect(page.locator('[data-stage-brand]')).toBeVisible();
		await expect(mapCanvases(page)).toHaveCount(1);

		await atlasMap(page).getByRole('button', { name: 'Exit fullscreen' }).click();
		await expect.poll(() => page.evaluate(() => document.fullscreenElement === null)).toBe(true);
		await expectUnmoved(page, 'fitz-roy', framed);
		for (const slug of IN_CHILE) {
			await inside(markOf(page, slug), atlasMap(page));
		}
		await expect(mapCanvases(page)).toHaveCount(1);
	});

	test('@webgl keeps its centre and zoom while the panel collapses and expands', async ({
		page,
		probe
	}) => {
		// A short wide window, where one world across the wider stage would need a closer zoom.
		await page.setViewportSize({ width: 1280, height: 720 });
		await openAtlasTopo(page, probe);
		await mapSettled(page);
		const contexts = await probe.contextsLive();
		const panel = page.getByRole('button', { name: 'Atlas panel' });
		const width = async () => (await atlasMap(page).boundingBox())!.width;
		const expanded = await width();
		const clusters = () =>
			marks(page).evaluateAll((elements) =>
				elements.map((element) => element.getAttribute('data-atlas-mark')).sort()
			);
		const view = async () => ({
			clusters: await clusters(),
			scale: await mapScale(page).textContent()
		});

		const expectHeld = async () => {
			const before = await view();
			const at = await markFromMiddle(page, 'mont-blanc');
			for (let turn = 0; turn < 3; turn += 1) {
				await panel.click();
				await expect.poll(width).toBeGreaterThan(expanded);
				await expectUnmoved(page, 'mont-blanc', at);
				expect(await view()).toEqual(before);
				await panel.click();
				await expect.poll(width).toBe(expanded);
				await expectUnmoved(page, 'mont-blanc', at);
				expect(await view()).toEqual(before);
			}
		};

		const overview = await markFromMiddle(page, 'mont-blanc');
		await test.step('as framed', expectHeld);
		await test.step('after the reader zooms and pans', async () => {
			await atlasMap(page).getByRole('button', { name: 'Zoom in on the map' }).click();
			await mapSettled(page);
			await dragMap(page, { x: 40, y: 20 });
			await expectHeld();
		});
		await test.step('Reset still restores the overview', async () => {
			await atlasMap(page).getByRole('button', { name: 'Reset the map view' }).click();
			await expectUnmoved(page, 'mont-blanc', overview);
		});

		await expect(mapCanvases(page)).toHaveCount(1);
		expect(await probe.contextsLive()).toBe(contexts);
	});

	test('@webgl a style that cannot load leaves the globe and the list, and can be tried again', async ({
		page,
		probe
	}) => {
		probe.tolerate({
			requests: /hiking-en\.json/,
			errors: /hiking-en\.json|status of 500|topographic atlas failed|AJAXError/
		});
		await page.route(STYLE_URL, (route) => route.fulfill({ status: 500, body: '' }));
		await page.goto('/atlas');
		await expectReadyStage(page);
		const globeContexts = await probe.contextsLive();

		await topoButton(page).click();

		const failure = page.locator('main [role="alert"]');
		await expect(failure).toContainText('The globe and the mountain list are still available.');
		await expect(mapCanvases(page)).toHaveCount(0);
		await expect.poll(() => probe.contextsLive()).toBe(globeContexts);
		await expect(
			row(page, /Fitz Roy/)
				.or(continent(page, 'Europe'))
				.first()
		).toBeVisible();

		await test.step('the way back to the globe works', async () => {
			await failure.getByRole('button', { name: 'Back to the globe' }).click();
			await expect(globeButton(page)).toHaveAttribute('aria-pressed', 'true');
			await expect(page.getByRole('button', { name: 'Reset view' })).toBeEnabled();
		});

		await test.step('and so does trying again', async () => {
			await stubAtlasStyle(page, probe);
			await topoButton(page).click();
			await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
			await expect(mapCanvases(page)).toHaveCount(1);
		});
	});
});

for (const [name, viewport] of [
	['390 px', { width: 390, height: 844 }],
	['320 px', { width: 320, height: 640 }],
	['short landscape', { width: 740, height: 360 }]
] as const) {
	test.describe(`atlas topographic map on a touch screen, ${name}`, () => {
		test.use({ reducedMotion: 'reduce', hasTouch: true, isMobile: true, viewport });

		test('@webgl keeps its controls clear and inside, and opens a mountain from a tap', async ({
			page,
			probe
		}) => {
			await page.setViewportSize(viewport);
			await openAtlasTopo(page, probe);
			const frame = atlasMap(page);

			await expect(frame.getByRole('button', { name: 'Reset the map view' })).toBeVisible();
			await unfoldControls(page);
			const controls = [
				page.getByRole('group', { name: 'Stage view' }),
				frame.getByRole('group', { name: 'Map zoom' }),
				frame.getByRole('button', { name: 'Reset the map view' }),
				frame.getByRole('button', { name: /mountain markers/ }),
				frame.locator('.maplibre-legend-control'),
				frame.locator('.maplibregl-ctrl-scale'),
				frame.locator('.maplibregl-ctrl-attrib')
			];
			const found = [];
			for (const control of controls) {
				await inside(control, frame);
				found.push((await control.boundingBox())!);
			}
			for (let a = 0; a < found.length; a += 1) {
				for (let b = a + 1; b < found.length; b += 1) {
					const [p, q] = [found[a]!, found[b]!];
					const apart =
						p.x + p.width <= q.x + 0.5 ||
						q.x + q.width <= p.x + 0.5 ||
						p.y + p.height <= q.y + 0.5 ||
						q.y + q.height <= p.y + 0.5;
					expect(apart, `controls ${a} and ${b}`).toBe(true);
				}
			}

			// A narrow stage keeps its bottom-left to the provider's logo, off the southern summits.
			const narrow = (await frame.boundingBox())!.width < 480;
			const stack = frame.locator('.maplibregl-ctrl-bottom-right > .maplibre-legend-control');
			await expect(stack).toHaveCount(narrow ? 1 : 0);

			await chooseCountry(page, 'Greece');
			await expect.poll(() => drawnSlugs(page)).toEqual([OLYMPUS.slug]);
			await frame.scrollIntoViewIfNeeded();
			await mapSettled(page);
			const { x, y } = await markAt(page, OLYMPUS.slug);
			await page.touchscreen.tap(x, y);

			await expect(page).toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
			await expect(topoButton(page)).toHaveAttribute('aria-pressed', 'true');
		});
	});
}

test.describe('atlas topographic map over the globe', () => {
	test('@webgl holds the globe’s rotation beneath the map and takes it up again after', async ({
		page,
		probe
	}) => {
		await stubAtlasStyle(page, probe);
		await page.goto('/atlas');
		await expectReadyStage(page);
		const orbiting = async () => (await globePosition(page))?.orbiting;
		await expect.poll(orbiting).toBe(true);

		await topoButton(page).click();
		await expect.poll(orbiting).toBe(false);

		await globeButton(page).click();
		await expect.poll(orbiting).toBe(true);
	});

	test.describe('with the camera at rest', () => {
		test.use({ reducedMotion: 'reduce' });

		test('@webgl keeps one viewer, whose camera is where the page is whenever 3D shows', async ({
			page,
			probe
		}) => {
			await stubAtlasStyle(page, probe);
			await page.goto('/atlas');
			await expectReadyStage(page);
			await cameraAtRest(page);
			const overview = (await globePosition(page))!;
			await page
				.locator('main .cesium-viewer canvas')
				.evaluate((canvas) => canvas.setAttribute('data-probe', 'first-viewer'));

			await topoButton(page).click();
			await continent(page, 'Europe').click();
			await row(page, /Mount Olympus/).click();
			await expect(mountainMap(page)).toBeVisible({ timeout: 60_000 });
			await page.getByRole('button', { name: '3D terrain' }).click();
			await expectCanonicalPose(page, OLYMPUS.camera);

			await topoButton(page).click();
			await headerAtlas(page).click();
			await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
			await expect(mapCanvases(page)).toHaveCount(1);
			// Leaving the continent, so the globe has the overview to come back to.
			await list(page)
				.getByRole('button', { name: /^Back to/ })
				.click();
			await globeButton(page).click();

			await expect
				.poll(async () => (await globePosition(page))?.distanceFromCenterMeters)
				.toBeCloseTo(overview.distanceFromCenterMeters, -3);
			await expect(page.locator('main canvas[data-probe="first-viewer"]')).toHaveCount(1);
			await expect(page.locator('.cesium-viewer')).toHaveCount(1);
			await expect(mapCanvases(page)).toHaveCount(0);
		});

		test('@webgl nothing waits for a globe the map covers', async ({ page, probe }) => {
			probe.tolerate({ requests: /assets\/1\/endpoint/ });
			await stubAtlasStyle(page, probe);
			// The terrain never answers, so the 3D stage never presents anything.
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route('https://api.cesium.com/v1/assets/1/endpoint**', async (route) => {
				await held;
				await route.abort('blockedbyclient');
			});
			await page.goto('/atlas');
			await topoButton(page).click();
			await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });

			await continent(page, 'Europe').click();
			await row(page, /Mount Olympus/).click();
			await expect(mountainMap(page)).toBeVisible({ timeout: 60_000 });
			const explore = page.getByRole('button', { name: /^Explor/ });
			const heading = page.getByRole('heading', { level: 1 });
			const before = await heading.textContent();
			await explore.click();

			await expect(heading).not.toHaveText(before!);
			await expect(explore).toHaveAttribute('aria-busy', 'false');
			await expect(page.getByRole('button', { name: 'Reset view' })).toHaveCount(0);
			probe.tolerate({ errors: /./ });
			release();
		});
	});
});

test.describe('atlas topographic map from the keyboard', () => {
	test.use({ reducedMotion: 'reduce' });

	test('@webgl a list link opens the mountain in the map, with no mark to tab through', async ({
		page,
		probe
	}) => {
		await openAtlasTopo(page, probe);
		expect(await marks(page).locator('a, button, [tabindex]').count()).toBe(0);
		await chooseCountry(page, 'Greece');

		await row(page, /Mount Olympus/).focus();
		await expect(preview(page)).toContainText('Mount Olympus');
		await page.keyboard.press('Enter');

		await expect(page).toHaveURL(new RegExp(`/mountains/${OLYMPUS.slug}$`));
		await expect(mountainMap(page)).toBeVisible();
	});
});
