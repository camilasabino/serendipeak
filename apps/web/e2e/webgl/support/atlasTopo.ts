import type { Locator, Page } from '@playwright/test';
import { expect, expectReadyStage, type StageProbe } from './stage';
import { FLAT_STYLE, STYLE_URL, type Point } from './topoMap';

export const globeButton = (page: Page) => page.getByRole('button', { name: '3D globe' });
export const topoButton = (page: Page) => page.getByRole('button', { name: 'Topo map' });
export const atlasMap = (page: Page) => page.getByRole('region', { name: 'Topographic atlas' });
export const atlasMapReady = (page: Page) =>
	atlasMap(page).getByRole('button', { name: 'Zoom in on the map' });
export const marks = (page: Page) => atlasMap(page).locator('[data-atlas-mark]');
export const markOf = (page: Page, slug: string) =>
	atlasMap(page).locator(`[data-atlas-mark~="${slug}"]`);
export const preview = (page: Page) => atlasMap(page).locator('[data-atlas-preview]');
export const mapScale = (page: Page) => atlasMap(page).locator('.maplibregl-ctrl-scale');

/** The flat style stands in for the provider's: the marks are the app's own, drawn over it. */
export async function stubAtlasStyle(page: Page, probe: StageProbe) {
	// Strict Mode builds the map twice in development; MapLibre cancels the first one's style request.
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
	await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));
}

export async function openAtlasTopo(page: Page, probe: StageProbe) {
	await stubAtlasStyle(page, probe);
	await page.goto('/atlas');
	await expectReadyStage(page);
	await topoButton(page).click();
	await expect(atlasMapReady(page)).toBeVisible({ timeout: 60_000 });
	await expect(marks(page).first()).toBeAttached();
}

/** Every mountain the map holds, in a mark of its own or counted in a cluster. */
export async function drawnSlugs(page: Page): Promise<string[]> {
	const held = await marks(page).evaluateAll((elements) =>
		elements.flatMap((element) => element.getAttribute('data-atlas-mark')!.split(' '))
	);

	return held.sort();
}

/** Where a mountain's mark, its own or its cluster's, stands on the page. */
export async function markAt(page: Page, slug: string): Promise<Point> {
	return markOf(page, slug).evaluate((element) => {
		const { x, y } = element.getBoundingClientRect();

		return { x, y };
	});
}

/** A mark's place from the middle of the map, which a change of the map's size leaves alone. */
export async function markFromMiddle(page: Page, slug: string): Promise<Point> {
	const frame = (await atlasMap(page).boundingBox())!;
	const { x, y } = await markAt(page, slug);

	return { x: x - frame.x - frame.width / 2, y: y - frame.y - frame.height / 2 };
}

/** Resolves once two reads of every mark agree, so a flight or an easing has finished. */
export async function mapSettled(page: Page) {
	let last = '';
	await expect
		.poll(async () => {
			const now = JSON.stringify(
				await marks(page).evaluateAll((elements) =>
					elements.map((element) => {
						const { x, y } = element.getBoundingClientRect();

						return [element.getAttribute('data-atlas-mark'), Math.round(x), Math.round(y)];
					})
				)
			);
			const same = now === last;
			last = now;

			return same;
		})
		.toBe(true);
}

export async function expectUnmoved(page: Page, slug: string, from: Point, tolerance = 1.5) {
	await mapSettled(page);
	const now = await markFromMiddle(page, slug);
	expect(Math.abs(now.x - from.x), `${slug} x`).toBeLessThanOrEqual(tolerance);
	expect(Math.abs(now.y - from.y), `${slug} y`).toBeLessThanOrEqual(tolerance);
}

export async function dragMap(page: Page, by: Point) {
	const frame = (await atlasMap(page).boundingBox())!;
	const from = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
	// Held a moment of frames before letting go, so the map carries no momentum on.
	await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
	await page.mouse.up();
	await mapSettled(page);
}

export async function inside(locator: Locator, frame: Locator) {
	const box = (await locator.boundingBox())!;
	const within = (await frame.boundingBox())!;
	expect(box.x).toBeGreaterThanOrEqual(within.x - 0.5);
	expect(box.y).toBeGreaterThanOrEqual(within.y - 0.5);
	expect(box.x + box.width).toBeLessThanOrEqual(within.x + within.width + 0.5);
	expect(box.y + box.height).toBeLessThanOrEqual(within.y + within.height + 0.5);
}
