import type { Page, Route } from '@playwright/test';
import { locateOnTile } from '../../src/inspection/elevation/terrariumTile';
import { METERS_PER_FOOT } from '../../src/units/unitSystem';
import { resetStub, serveMountain, useScenario } from '../ssr/support';
import { MAPTERHORN_TILES } from './support/mapterhornTile';
import { DESKTOP, expect, test } from './support/stage';
import {
	done,
	inspect,
	inspectionCard,
	markCenter,
	measure,
	measurementCard,
	MATTERHORN,
	middleOf,
	openTopo,
	region,
	shownCoordinates
} from './support/topoMap';

// Each cell of the served tile is 8 m higher than the one to its left, so the height a point reads is
// a function of where in the tile it falls, and the browser's own decoding has to be right to match it.
const METERS_PER_COLUMN = 8;

/** A lossless WebP of Terrarium heights, made by the browser's own encoder. */
async function gradientTile(page: Page): Promise<Buffer> {
	const scratch = await page.context().newPage();
	try {
		const base64 = await scratch.evaluate(async (metersPerColumn) => {
			const canvas = document.createElement('canvas');
			canvas.width = 512;
			canvas.height = 512;
			const context = canvas.getContext('2d')!;
			const image = context.createImageData(512, 512);
			for (let y = 0; y < 512; y += 1) {
				for (let x = 0; x < 512; x += 1) {
					const shifted = x * metersPerColumn + 32768;
					image.data.set([shifted >> 8, shifted & 255, 0, 255], (y * 512 + x) * 4);
				}
			}
			context.putImageData(image, 0, 0);
			const blob = await new Promise<Blob | null>((resolve) =>
				canvas.toBlob(resolve, 'image/webp', 1)
			);
			let binary = '';
			for (const byte of new Uint8Array(await blob!.arrayBuffer())) {
				binary += String.fromCharCode(byte);
			}

			return btoa(binary);
		}, METERS_PER_COLUMN);

		return Buffer.from(base64, 'base64');
	} finally {
		await scratch.close();
	}
}

interface TileServer {
	requests: string[];
	/** Holds every tile response until `release` is called. */
	hold(): void;
	release(): void;
	answerWith(handler: (route: Route) => Promise<void>): void;
}

async function serveTiles(page: Page): Promise<TileServer> {
	const tile = await gradientTile(page);
	const requests: string[] = [];
	let gate: Promise<void> = Promise.resolve();
	let open: () => void = () => undefined;
	let answer = (route: Route) =>
		route.fulfill({
			contentType: 'image/webp',
			headers: { 'access-control-allow-origin': '*' },
			body: tile
		});
	await page.route(MAPTERHORN_TILES, async (route) => {
		requests.push(route.request().url());
		await gate;
		await answer(route);
	});

	return {
		requests,
		hold: () => {
			gate = new Promise((resolve) => {
				open = resolve;
			});
		},
		release: () => open(),
		answerWith: (handler) => {
			answer = handler;
		}
	};
}

/** What the gradient tile reads at the place the card shows, to the card's nearest 5 m. */
async function expectedMeters(page: Page): Promise<number> {
	const place = await shownCoordinates(page);
	const { column } = locateOnTile(place)!;

	return METERS_PER_COLUMN * (column - 0.5);
}

const elevationFigure = (page: Page) =>
	inspectionCard(page).getByText(/^-?[\d,]+ (m|ft)$|^Loading elevation…$|^Elevation unavailable$/);

test.beforeEach(async ({ request, page }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	await serveMountain(request, MATTERHORN);
	await page.setViewportSize(DESKTOP);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl @lifecycle topographic terrain elevation', () => {
	test('shows the coordinates at once and the height when its tile arrives', async ({
		page,
		probe
	}) => {
		const tiles = await serveTiles(page);
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();
		tiles.hold();
		const middle = await middleOf(page);

		await page.mouse.click(middle.x + 80, middle.y + 50);

		await expect(inspectionCard(page)).toContainText('WGS 84');
		await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
		await expect(elevationFigure(page)).toHaveText('Loading elevation…');
		await expect(
			inspectionCard(page).getByRole('button', { name: 'Copy coordinates' })
		).toBeEnabled();
		tiles.release();

		await expect(elevationFigure(page)).toHaveText(/^[\d,]+ m$/);
		const shown = Number((await elevationFigure(page).textContent())!.replace(/[^\d]/g, ''));
		expect(Math.abs(shown - (await expectedMeters(page)))).toBeLessThanOrEqual(5);
		await expect(inspectionCard(page)).toContainText('Approx. terrain elevation');
		// The credit is the map's, always visible beside the card and never a line of the card itself.
		await expect(inspectionCard(page)).not.toContainText(/Mapterhorn|DEM/);
		await expect(
			region(page).locator('.maplibregl-ctrl-attrib a[href="https://mapterhorn.com/attribution"]')
		).toBeVisible();
		await expect(page.getByRole('status').filter({ hasText: 'Selected location' })).toContainText(
			'Approximate terrain elevation'
		);
		expect(tiles.requests).toHaveLength(1);
		expect(tiles.requests[0]).toMatch(/\/12\/\d+\/\d+\.webp$/);
	});

	test('rewords the height in feet without another request, and replaces it with the next point', async ({
		page,
		probe
	}) => {
		const tiles = await serveTiles(page);
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();
		const middle = await middleOf(page);
		await page.mouse.click(middle.x + 80, middle.y + 50);
		await expect(elevationFigure(page)).toHaveText(/^[\d,]+ m$/);
		const meters = Number((await elevationFigure(page).textContent())!.replace(/[^\d]/g, ''));

		await page
			.getByRole('group', { name: 'Units' })
			.getByRole('button', { name: 'Imperial, feet' })
			.click();

		await expect(elevationFigure(page)).toHaveText(/^[\d,]+ ft$/);
		const feet = Number((await elevationFigure(page).textContent())!.replace(/[^\d]/g, ''));
		expect(Math.abs(feet * METERS_PER_FOOT - meters)).toBeLessThan(5);
		expect(tiles.requests).toHaveLength(1);

		// Further east, still in the same tile, where the served ground is higher.
		const first = await shownCoordinates(page);
		await page.mouse.click(middle.x + 140, middle.y + 90);
		await expect
			.poll(async () => (await shownCoordinates(page)).longitude)
			.toBeGreaterThan(first.longitude);
		await expect
			.poll(async () => Number((await elevationFigure(page).textContent())!.replace(/[^\d]/g, '')))
			.toBeGreaterThan(feet);
		await expect(elevationFigure(page)).toHaveText(/ft$/);
		expect(tiles.requests).toHaveLength(1);
	});

	test('says the height is unavailable when its tile fails, and keeps the tool working', async ({
		page,
		probe
	}) => {
		probe.tolerate({ requests: /tiles\.mapterhorn\.com/, errors: /mapterhorn|500/ });
		const tiles = await serveTiles(page);
		tiles.answerWith((route) => route.fulfill({ status: 500, body: 'unavailable' }));
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();
		const middle = await middleOf(page);
		const at = { x: middle.x + 80, y: middle.y + 50 };

		await page.mouse.click(at.x, at.y);

		await expect(elevationFigure(page)).toHaveText('Elevation unavailable');
		await expect(inspectionCard(page).locator('dd')).toHaveCount(2);
		await expect(
			inspectionCard(page).getByRole('button', { name: 'Copy coordinates' })
		).toBeVisible();
		await expect(page.getByRole('status').filter({ hasText: 'Selected location' })).toContainText(
			'Terrain elevation unavailable'
		);
	});

	test('remembers a tile the provider does not have, and asks for it once', async ({
		page,
		probe
	}) => {
		probe.tolerate({ requests: /tiles\.mapterhorn\.com/, errors: /mapterhorn|404/ });
		const tiles = await serveTiles(page);
		tiles.answerWith((route) => route.fulfill({ status: 404, body: 'no tile' }));
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();
		const middle = await middleOf(page);

		await page.mouse.click(middle.x + 80, middle.y + 50);
		await expect(elevationFigure(page)).toHaveText('Elevation unavailable');
		await page.mouse.click(middle.x + 110, middle.y + 50);
		await expect.poll(async () => (await shownCoordinates(page)).longitude).toBeGreaterThan(7.66);
		await expect(elevationFigure(page)).toHaveText('Elevation unavailable');

		expect(tiles.requests).toHaveLength(1);
	});

	test('retries a failed lookup when the same point is chosen again', async ({ page, probe }) => {
		probe.tolerate({ requests: /tiles\.mapterhorn\.com/, errors: /mapterhorn|500/ });
		const tiles = await serveTiles(page);
		const body = await gradientTile(page);
		tiles.answerWith((route) => route.fulfill({ status: 500, body: 'unavailable' }));
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();
		const middle = await middleOf(page);
		const at = { x: middle.x + 80, y: middle.y + 50 };
		await page.mouse.click(at.x, at.y);
		await expect(elevationFigure(page)).toHaveText('Elevation unavailable');

		tiles.answerWith((route) =>
			route.fulfill({
				contentType: 'image/webp',
				headers: { 'access-control-allow-origin': '*' },
				body
			})
		);
		await page.mouse.click(at.x, at.y);

		await expect(elevationFigure(page)).toHaveText(/^[\d,]+ m$/);
		expect(tiles.requests).toHaveLength(2);
	});

	test('drops the lookup when the tool is left, and shows nothing stale when it is reopened', async ({
		page,
		probe
	}) => {
		// Leaving the tool abandons the download of the tile still in flight; the browser reports that.
		probe.tolerate({ requests: /tiles\.mapterhorn\.com\/.*ERR_ABORTED/ });
		const tiles = await serveTiles(page);
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();
		tiles.hold();
		const middle = await middleOf(page);
		await page.mouse.click(middle.x + 80, middle.y + 50);
		await expect(elevationFigure(page)).toHaveText('Loading elevation…');

		await measure(page).click();
		await expect(measurementCard(page)).toBeVisible();
		await expect(inspectionCard(page)).toHaveCount(0);
		tiles.release();
		await inspect(page).click();

		await expect(inspectionCard(page)).toContainText(
			'Select a point on the map to view its coordinates and approximate elevation.'
		);
		await expect(inspectionCard(page)).not.toContainText('terrain elevation');
		await done(inspectionCard(page)).click();
		await expect(inspectionCard(page)).toHaveCount(0);
		expect(probe.errors()).toEqual([]);
	});

	test('looks up the middle of the map too, and leaves the map and the measurement alone', async ({
		page,
		probe
	}) => {
		const tiles = await serveTiles(page);
		await openTopo(page, probe, MATTERHORN);
		await inspect(page).click();

		await markCenter(inspectionCard(page)).click();

		await expect(elevationFigure(page)).toHaveText(/^[\d,]+ m$/);
		await done(inspectionCard(page)).click();
		await measure(page).click();
		await expect(measurementCard(page)).toBeVisible();
		await expect(measurementCard(page)).not.toContainText('elevation');
		expect(tiles.requests).toHaveLength(1);
	});
});
