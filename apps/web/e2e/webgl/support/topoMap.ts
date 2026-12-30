import type { Locator, Page } from '@playwright/test';
import { summitZoom } from '../../../src/topo/summitView';
import { ACONCAGUA, expect, expectReadyStage, framesPass, type StageProbe } from './stage';

export const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
export const FLAT_STYLE = {
	version: 8,
	name: 'e2e',
	sources: {},
	layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#2b3a2f' } }]
};

/** A style that draws a provider credit as long as the real one's, which wraps on a phone. */
export const CREDITED_STYLE = {
	...FLAT_STYLE,
	sources: {
		credit: {
			type: 'geojson',
			data: { type: 'FeatureCollection', features: [] },
			attribution:
				'© Maptoolkit | © Mapterhorn | © OpenStreetMap contributors | Sources: Copernicus DEM, SwissALTI3D, swisstopo'
		}
	},
	layers: [
		...FLAT_STYLE.layers,
		{ id: 'credit', type: 'line', source: 'credit', paint: { 'line-color': '#fff' } }
	]
};

export const MONT_BLANC = {
	...ACONCAGUA,
	slug: 'mont-blanc',
	name: 'Mont Blanc',
	coordinates: { latitude: 45.8327056, longitude: 6.8651706 },
	elevationMeters: 4807
};
export const MATTERHORN = {
	...ACONCAGUA,
	slug: 'matterhorn',
	name: 'Matterhorn',
	coordinates: { latitude: 45.9764263, longitude: 7.6586024 },
	elevationMeters: 4478
};
export const CERRO_TORRE = {
	...ACONCAGUA,
	slug: 'cerro-torre',
	name: 'Cerro Torre',
	coordinates: { latitude: -49.2906, longitude: -73.09901 },
	elevationMeters: 3133
};
export const TAVEUNI = {
	...ACONCAGUA,
	slug: 'taveuni',
	name: 'Taveuni',
	coordinates: { latitude: -16.85, longitude: 179.97 },
	elevationMeters: 1241
};

const EQUATOR_METERS = 40_075_016.686;
const METERS_PER_DEGREE = 111_320;

export const region = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
export const ready = (page: Page) =>
	region(page).getByRole('button', { name: 'Zoom in on the map' });
export const inspect = (page: Page) => region(page).getByRole('button', { name: 'Point info' });
export const measure = (page: Page) =>
	region(page).getByRole('button', { name: 'Measure distance' });
export const inspectionCard = (page: Page) =>
	region(page).getByRole('group', { name: 'Point info' });
export const measurementCard = (page: Page) =>
	region(page).getByRole('group', { name: 'Distance measurement' });
export const markCenter = (card: Locator) => card.getByRole('button', { name: 'Use map center' });
export const copyCoordinates = (page: Page) =>
	inspectionCard(page).getByRole('button', { name: 'Copy coordinates' });
export const done = (card: Locator) => card.getByRole('button', { name: 'Done' });
export const mapCanvas = (page: Page) => region(page).locator('canvas.maplibregl-canvas');

export interface Point {
	x: number;
	y: number;
}

export async function openTopo(
	page: Page,
	probe: StageProbe,
	mountain: { slug: string },
	{ stageReady = true, style = FLAT_STYLE }: { stageReady?: boolean; style?: object } = {}
) {
	// Strict Mode builds the map twice in development; MapLibre cancels the first one's style request.
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
	await page.route(STYLE_URL, (route) => route.fulfill({ json: style }));
	await page.goto(`/mountains/${mountain.slug}`);
	if (stageReady) {
		await expectReadyStage(page);
	}
	await page.getByRole('button', { name: 'Topo map' }).click();
	await expect(ready(page)).toBeVisible({ timeout: 60_000 });
}

export async function frameOf(page: Page) {
	return (await region(page).boundingBox())!;
}

export async function middleOf(page: Page): Promise<Point> {
	const frame = await frameOf(page);

	return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

/** The ground a CSS pixel covers where the map opens on the summit, from the map's own zoom rule. */
export async function metersPerPixel(page: Page, latitude: number): Promise<number> {
	const { width, height } = await frameOf(page);
	const zoom = summitZoom(latitude, { width, height });

	return (EQUATOR_METERS * Math.cos((latitude * Math.PI) / 180)) / 512 / 2 ** zoom;
}

/** Degrees of longitude one CSS pixel spans at a latitude, at the zoom the map opens on. */
export async function degreesPerPixel(page: Page, latitude: number): Promise<number> {
	return (
		(await metersPerPixel(page, latitude)) /
		(METERS_PER_DEGREE * Math.cos((latitude * Math.PI) / 180))
	);
}

/** The latitude and longitude the card shows, in degrees. */
export async function shownCoordinates(
	page: Page
): Promise<{ latitude: number; longitude: number }> {
	const [latitude, longitude] = (await inspectionCard(page).locator('dd').allTextContents()).map(
		(text) => (/[SW]$/.test(text) ? -1 : 1) * Number.parseFloat(text)
	);
	expect(Number.isFinite(latitude) && Number.isFinite(longitude)).toBe(true);

	return { latitude: latitude!, longitude: longitude! };
}

type Rgb = readonly [number, number, number];

/** The colours of a square of the page around a point, read from a screenshot of what was drawn. */
export async function patch(page: Page, point: Point, radius = 2): Promise<Rgb[]> {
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

const isInk = ([r, g, b]: Rgb) => r < 45 && g < 45 && b < 45;

/** Whether the marker's dark disc is on screen at a point; polled, as software GL paints slowly. */
export async function markerShownAt(page: Page, point: Point, shown: boolean) {
	// A panel over the map is as dark as the marker, and would answer for it.
	expect(
		await page.evaluate(
			({ x, y }) => document.elementFromPoint(x, y)?.closest('.maplibregl-map') !== null,
			point
		),
		'the point is on the map'
	).toBe(true);
	await expect
		.poll(async () => (await patch(page, point, 1)).filter(isInk).length >= 5, {
			message: 'the inspection marker'
		})
		.toBe(shown);
}

export async function drag(page: Page, from: Point, to: Point) {
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 8 });
	await releaseAtRest(page);
}

// MapLibre flings the map by the moves of the last 160 ms, timed by the frame that applied each one,
// so the pointer is held that long past the frames of its last move. The wait is part of the gesture,
// not a readiness signal.
export async function releaseAtRest(page: Page) {
	await framesPass(page, 2);
	await page.waitForTimeout(200);
	await page.mouse.up();
}

/** Resolves once two reads of the summit's place agree, so the map's easing has finished. */
export async function summitSettled(page: Page) {
	let last = '';
	await expect
		.poll(async () => {
			// Two reads with no frame between them agree however fast the map is moving.
			await framesPass(page, 3);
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

export async function summitCenter(page: Page): Promise<Point> {
	const box = (await region(page)
		.getByRole('img', { name: /summit/ })
		.boundingBox())!;

	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export interface Box {
	name: string;
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export async function boxes(locator: Locator, name: string): Promise<Box[]> {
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

export const overlap = (a: Box, b: Box) =>
	a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
