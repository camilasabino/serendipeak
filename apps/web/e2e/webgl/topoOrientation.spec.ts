import type { Locator, Page } from '@playwright/test';
import {
	ACONCAGUA,
	DESKTOP,
	OLYMPUS,
	expect,
	expectCanonicalPose,
	expectReadyStage,
	framesPass,
	liveViewers,
	test,
	unfoldControls,
	type StageProbe
} from './support/stage';
import { releaseAtRest } from './support/topoMap';

const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
const FLAT_STYLE = {
	version: 8,
	name: 'e2e',
	sources: {},
	layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#2b3a2f' } }]
};

const region = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
const northArrow = (page: Page) =>
	region(page).locator('.maplibregl-ctrl-bottom-right > [aria-hidden="true"]');
const scaleGroup = (page: Page) => region(page).getByRole('group', { name: 'Map scale' });
const mapCanvas = (page: Page) => region(page).locator('canvas.maplibregl-canvas');
const units = (page: Page) => page.getByRole('group', { name: 'Units' });

interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

async function openTopo(page: Page, probe: StageProbe, slug: string) {
	// Strict Mode builds the map twice in development; MapLibre cancels the first one's style request.
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
	await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));
	await page.goto(`/mountains/${slug}`);
	await expectReadyStage(page);
	await page.getByRole('button', { name: 'Topo map' }).click();
	await expect(northArrow(page)).toBeVisible({ timeout: 60_000 });
	await expect(scaleGroup(page)).toHaveText(/\S/);
}

async function boxOf(locator: Locator): Promise<Box> {
	const rect = (await locator.boundingBox())!;

	return {
		left: rect.x,
		top: rect.y,
		right: rect.x + rect.width,
		bottom: rect.y + rect.height
	};
}

const overlaps = (a: Box, b: Box) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

interface ScaleReading {
	text: string;
	widthPx: number;
}

async function readScale(page: Page): Promise<ScaleReading> {
	return scaleGroup(page).evaluate((element) => ({
		text: element.textContent!.replace(/ /g, ' ').trim(),
		widthPx: element.getBoundingClientRect().width
	}));
}

async function summitCentre(page: Page): Promise<{ x: number; y: number }> {
	const box = await boxOf(region(page).getByRole('img', { name: /summit/ }));

	return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
}

// The summit's offset from the middle of the map swings round it if the map turns, so a map that
// stays put under every rotation gesture leaves the summit exactly where it was.
// The marker snaps to whole pixels once the map is idle, so positions agree to within one.
function expectSamePlace(actual: { x: number; y: number }, expected: { x: number; y: number }) {
	expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(1);
	expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(1);
}

async function settled(page: Page) {
	let last = await summitCentre(page);
	await expect
		.poll(async () => {
			// Two reads with no frame between them agree however fast the map is moving.
			await framesPass(page, 3);
			const now = await summitCentre(page);
			const still = now.x === last.x && now.y === last.y;
			last = now;
			return still;
		})
		.toBe(true);

	return last;
}

async function tryToTurn(page: Page) {
	const frame = await boxOf(mapCanvas(page));
	const x = (frame.left + frame.right) / 2;
	const y = (frame.top + frame.bottom) / 2;

	await mapCanvas(page).focus();
	for (let press = 0; press < 6; press += 1) {
		await page.keyboard.press('Shift+ArrowRight');
		await page.keyboard.press('Shift+ArrowLeft');
		await page.keyboard.press('Shift+ArrowRight');
	}
	await page.mouse.move(x, y);
	await page.mouse.down({ button: 'right' });
	await page.mouse.move(x + 120, y + 10, { steps: 8 });
	await page.mouse.up({ button: 'right' });
	await page.mouse.move(x, y);
}

test.describe('@webgl @lifecycle topographic orientation and scale', () => {
	test('measures, never turns, and stays north-up through navigation', async ({ page, probe }) => {
		await page.setViewportSize(DESKTOP);
		await openTopo(page, probe, ACONCAGUA.slug);

		const opening = await readScale(page);
		const summit = await summitCentre(page);

		await test.step('keeps the north arrow clear of the credit, the logo and the controls', async () => {
			const frame = await boxOf(region(page));
			const credit = await boxOf(region(page).locator('.maplibregl-ctrl-attrib'));
			const logo = await boxOf(region(page).locator('.maplibregl-ctrl-bottom-left > :last-child'));
			const scale = await boxOf(scaleGroup(page));
			const arrow = await boxOf(northArrow(page));
			const toolbar = await boxOf(
				region(page).getByRole('button', { name: 'Return to the summit' })
			);

			expect(overlaps(scale, logo)).toBe(false);
			expect(overlaps(arrow, credit)).toBe(false);
			expect(overlaps(arrow, toolbar)).toBe(false);
			expect(arrow.bottom).toBeLessThanOrEqual(credit.top);
			expect(credit.right).toBeLessThanOrEqual(frame.right);
			expect(arrow.right).toBeLessThanOrEqual(frame.right);
			await expect(northArrow(page)).toHaveText('N');
			await expect(region(page).getByRole('button', { name: /north|compass/i })).toHaveCount(0);
		});

		await test.step('the bar follows the zoom and the unit system, and moves nothing', async () => {
			expect(opening.text).toMatch(/^[\d.]+ (m|km)$/);
			expect(opening.widthPx).toBeLessThanOrEqual(120);

			await region(page).getByRole('button', { name: 'Zoom in on the map' }).click();
			await expect.poll(async () => (await readScale(page)).text).not.toBe(opening.text);
			expect((await readScale(page)).text).toMatch(/^[\d.]+ (m|km)$/);
			const zoomedSummit = await settled(page);

			await units(page).getByRole('button', { name: 'Imperial, feet' }).click();
			await expect.poll(async () => (await readScale(page)).text).toMatch(/^[\d.]+ (ft|mi)$/);
			expectSamePlace(await settled(page), zoomedSummit);

			await units(page).getByRole('button', { name: 'Metric, meters' }).click();
			await expect.poll(async () => (await readScale(page)).text).toMatch(/^[\d.]+ (m|km)$/);

			await region(page).getByRole('button', { name: 'Return to the summit' }).click();
			await expect.poll(async () => (await readScale(page)).text).toBe(opening.text);
		});

		await test.step('keyboard, right-drag and Ctrl + drag leave the map facing north', async () => {
			await mapCanvas(page).focus();
			await page.keyboard.press('ArrowLeft');
			await expect
				.poll(async () => Math.abs((await summitCentre(page)).x - summit.x))
				.toBeGreaterThan(20);
			const offCentre = await settled(page);

			await tryToTurn(page);

			expectSamePlace(await settled(page), offCentre);

			// With rotation off, Ctrl + drag is a plain pan: it carries the summit by the drag, and a
			// turn would swing it round the middle of the map instead.
			const frame = await boxOf(mapCanvas(page));
			const x = (frame.left + frame.right) / 2;
			const y = (frame.top + frame.bottom) / 2;
			await page.keyboard.down('Control');
			await page.mouse.move(x, y);
			await page.mouse.down();
			await page.mouse.move(x + 120, y + 10, { steps: 8 });
			await releaseAtRest(page);
			await page.keyboard.up('Control');
			const panned = await settled(page);
			expectSamePlace(panned, { x: offCentre.x + 120, y: offCentre.y + 10 });
			await expect(northArrow(page)).toBeVisible();
		});

		await test.step('Return to the summit is north-up with the same scale and centre', async () => {
			await region(page).getByRole('button', { name: 'Return to the summit' }).click();

			await expect
				.poll(async () => Math.abs((await summitCentre(page)).x - summit.x))
				.toBeLessThanOrEqual(1);
			expectSamePlace(await settled(page), summit);
			expect(await readScale(page)).toEqual(opening);
		});

		await test.step('another mountain opens north-up, and the 3D stage keeps its camera', async () => {
			await page.evaluate((target) => {
				void (
					window as Window & { next?: { router: { push(url: string): Promise<boolean> } } }
				).next!.router.push(target);
			}, `/mountains/${OLYMPUS.slug}`);

			await expect(page.getByRole('heading', { level: 1 })).toHaveText(OLYMPUS.name);
			await expect(region(page)).toHaveAccessibleName(`Topographic map around ${OLYMPUS.name}`);
			await expect(northArrow(page)).toBeVisible();

			await page.getByRole('button', { name: '3D terrain' }).click();
			await expect(region(page)).toHaveCount(0);
			await expectCanonicalPose(page, OLYMPUS.camera);
			expect(await liveViewers(page)).toEqual({ canvases: 1, viewers: 1 });
		});
	});

	for (const viewport of [
		{ name: '320 px', size: { width: 320, height: 568 } },
		{ name: '390 px', size: { width: 390, height: 844 } },
		{ name: 'mobile landscape', size: { width: 667, height: 375 } }
	]) {
		test(`lays the controls out without overlap or overflow at ${viewport.name}`, async ({
			page,
			probe
		}) => {
			await page.setViewportSize(viewport.size);
			await openTopo(page, probe, ACONCAGUA.slug);
			await unfoldControls(page);

			const frame = await boxOf(region(page));
			const scale = await boxOf(scaleGroup(page));
			const credit = await boxOf(region(page).locator('.maplibregl-ctrl-attrib'));
			const logo = await boxOf(region(page).locator('.maplibregl-ctrl-bottom-left > :last-child'));
			const arrowShown = await northArrow(page).isVisible();
			const arrow = arrowShown ? await boxOf(northArrow(page)) : undefined;
			const controls = await Promise.all(
				(await region(page).getByRole('button').all()).map(async (button) => ({
					name: (await button.getAttribute('aria-label')) ?? (await button.innerText()),
					box: await boxOf(button)
				}))
			);

			expect(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= document.documentElement.clientWidth
				)
			).toBe(true);
			for (const box of [scale, credit, logo, ...(arrow ? [arrow] : [])]) {
				expect(box.left).toBeGreaterThanOrEqual(frame.left);
				expect(box.right).toBeLessThanOrEqual(frame.right);
				expect(box.bottom).toBeLessThanOrEqual(frame.bottom);
			}
			expect(overlaps(scale, logo)).toBe(false);
			if (arrow) {
				expect(overlaps(arrow, credit)).toBe(false);
				expect(overlaps(scale, arrow)).toBe(false);
				for (const { name, box } of controls) {
					expect(overlaps(box, arrow), `${name} clear of the north arrow`).toBe(false);
				}
			}
			for (const { name, box } of controls) {
				expect(overlaps(box, scale), `${name} clear of the scale`).toBe(false);
			}
		});
	}
});
