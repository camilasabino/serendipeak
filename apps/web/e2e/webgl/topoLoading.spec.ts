import type { Page, Route } from '@playwright/test';
import { resetStub } from '../ssr/support';
import { atlasMap, atlasMapReady, globeButton, topoButton } from './support/atlasTopo';
import { BARE_PEAK, DESKTOP, expect, expectReadyStage, test } from './support/stage';
import { mapCanvas, ready, region, STYLE_URL } from './support/topoMap';
import { filledVectorTile } from './support/vectorTile';

const VECTOR_TILES = 'https://vector.e2e.invalid/';
const RASTER_TILES = 'https://raster.e2e.invalid/';
const LAND_TILE = filledVectorTile('land');
// Past the app's own deadline for a view, which these cases wait out for real.
const PAST_THE_DEADLINE = { timeout: 25_000 };

const STYLE = {
	version: 8,
	name: 'e2e-tiled',
	sources: {
		ground: { type: 'vector', tiles: [`${VECTOR_TILES}{z}/{x}/{y}.pbf`], maxzoom: 14 }
	},
	layers: [
		{ id: 'paper', type: 'background', paint: { 'background-color': '#f4f1ea' } },
		{
			id: 'land',
			type: 'fill',
			source: 'ground',
			'source-layer': 'land',
			paint: { 'fill-color': '#2b3a2f' }
		}
	]
};

const SHADED_STYLE = {
	...STYLE,
	sources: {
		...STYLE.sources,
		shade: { type: 'raster', tiles: [`${RASTER_TILES}{z}/{x}/{y}.png`], tileSize: 256 }
	},
	layers: [...STYLE.layers, { id: 'shade', type: 'raster', source: 'shade' }]
};

const loader = (page: Page) => page.getByRole('status').getByText('Loading the topographic map...');
const failure = (page: Page) =>
	page.getByRole('alert').filter({ hasText: 'The topographic map could not be loaded.' });
const retry = (page: Page) => page.getByRole('button', { name: 'Try again' });
const explore = (page: Page) => page.getByRole('button', { name: /^Explor/ });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const terrain = (page: Page) => page.getByRole('button', { name: '3D terrain' });

type Answer = (route: Route) => Promise<void>;

const CORS = { 'access-control-allow-origin': '*' };
const served: Answer = (route) => route.fulfill({ status: 200, body: LAND_TILE, headers: CORS });
const broken: Answer = (route) => route.fulfill({ status: 500, body: '', headers: CORS });

/** Answers requests as the test says, holding them while it says nothing. */
async function control(page: Page, url: string, initial?: Answer) {
	let answer = initial;
	let requests = 0;
	const held: Route[] = [];
	await page.route(url, async (route) => {
		requests += 1;
		if (answer) await answer(route);
		else held.push(route);
	});

	return {
		requests: () => requests,
		hold() {
			answer = undefined;
		},
		async answerWith(next: Answer) {
			answer = next;
			// A request the map gave up on can no longer be answered.
			await Promise.all(held.splice(0).map((route) => next(route).catch(() => undefined)));
		}
	};
}

const vectorTiles = (page: Page, initial?: Answer) => control(page, `${VECTOR_TILES}**`, initial);
const styleRequests = (page: Page, initial?: Answer) => control(page, STYLE_URL, initial);
const styled =
	(style: object): Answer =>
	(route) =>
		route.fulfill({ json: style });

async function useStyle(page: Page, style: object) {
	await page.route(STYLE_URL, (route) => route.fulfill({ json: style }));
}

async function openMountain(page: Page) {
	await page.goto(`/mountains/${BARE_PEAK.slug}`);
	await expectReadyStage(page);
}

test.beforeEach(async ({ page, probe, request }) => {
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)|e2e\.invalid.*ERR_ABORTED/ });
	await resetStub(request);
	await page.setViewportSize(DESKTOP);
});

test('@webgl stays covered until the tiles of each mountain have been drawn', async ({ page }) => {
	const tiles = await vectorTiles(page);
	await useStyle(page, STYLE);
	await openMountain(page);

	await topoButton(page).click();
	await expect.poll(tiles.requests).toBeGreaterThan(0);
	await expect(loader(page)).toBeVisible();
	await expect(ready(page)).toHaveCount(0);

	await tiles.answerWith(served);
	await expect(ready(page)).toBeVisible();
	await expect(loader(page)).toHaveCount(0);

	await region(page).getByRole('button', { name: 'Zoom out on the map' }).click();
	await expect(loader(page)).toHaveCount(0);

	tiles.hold();
	await explore(page).click();
	await expect(heading(page)).not.toHaveText(BARE_PEAK.name);
	await expect(loader(page)).toBeVisible();
	await expect(ready(page)).toHaveCount(0);

	await tiles.answerWith(served);
	await expect(ready(page)).toBeVisible();
	await expect(loader(page)).toHaveCount(0);
});

test('@webgl shows a mountain already drawn again without asking for it twice', async ({
	page
}) => {
	const tiles = await vectorTiles(page, served);
	await useStyle(page, STYLE);
	await openMountain(page);
	await topoButton(page).click();
	await expect(ready(page)).toBeVisible();
	await explore(page).click();
	await expect(heading(page)).not.toHaveText(BARE_PEAK.name);
	await expect(ready(page)).toBeVisible();
	const asked = tiles.requests();
	tiles.hold();

	await page.goBack();

	await expect(heading(page)).toHaveText(BARE_PEAK.name);
	await expect(ready(page)).toBeVisible();
	await expect(loader(page)).toHaveCount(0);
	expect(tiles.requests()).toBe(asked);
});

test('@webgl does not wait for an optional layer that never arrives', async ({ page }) => {
	await vectorTiles(page, served);
	const raster = await control(page, `${RASTER_TILES}**`);
	await useStyle(page, SHADED_STYLE);
	await openMountain(page);

	await topoButton(page).click();
	await expect.poll(raster.requests).toBeGreaterThan(0);

	await expect(ready(page)).toBeVisible();
	await expect(loader(page)).toHaveCount(0);
	await expect(failure(page)).toHaveCount(0);
});

test('@webgl shows a base map that one failed tile only leaves a gap in', async ({
	page,
	probe
}) => {
	probe.tolerate({ requests: /vector\.e2e/, errors: /Failed to load resource/ });
	let failed = 0;
	await page.route(`${VECTOR_TILES}**`, (route) =>
		failed++ === 0 ? broken(route) : served(route)
	);
	await useStyle(page, STYLE);
	await openMountain(page);

	await topoButton(page).click();

	await expect(ready(page)).toBeVisible();
	await expect(failure(page)).toHaveCount(0);
	expect(failed).toBeGreaterThan(1);
});

const DESTINATIONS = [
	{ name: 'Today', path: '/', mapReady: ready },
	{ name: 'a mountain', path: `/mountains/${BARE_PEAK.slug}`, mapReady: ready },
	{ name: 'the atlas', path: '/atlas', mapReady: atlasMapReady }
];

for (const { name, path, mapReady } of DESTINATIONS) {
	test(`@webgl fails ${name} without base tiles, and draws it on a retry`, async ({
		page,
		probe
	}) => {
		probe.tolerate({
			requests: /vector\.e2e/,
			errors: /Failed to load resource|The topographic (map|atlas) failed/
		});
		const tiles = await vectorTiles(page, broken);
		await useStyle(page, STYLE);
		await page.goto(path);
		await expectReadyStage(page);

		await topoButton(page).click();

		await expect(failure(page)).toBeVisible();
		await expect(loader(page)).toHaveCount(0);
		await expect(mapReady(page)).toHaveCount(0);
		await expect(page.locator('canvas.maplibregl-canvas')).toHaveCount(0);

		await tiles.answerWith(served);
		await retry(page).click();

		await expect(mapReady(page)).toBeVisible();
		await expect(failure(page)).toHaveCount(0);
		await expect(loader(page)).toHaveCount(0);
	});
}

test('@webgl gives up on base tiles that never arrive, rather than show bare ground', async ({
	page,
	probe
}) => {
	probe.tolerate({ errors: /The topographic map failed/ });
	await vectorTiles(page);
	await useStyle(page, STYLE);
	await openMountain(page);

	await topoButton(page).click();
	await expect(loader(page)).toBeVisible();

	await expect(failure(page)).toBeVisible(PAST_THE_DEADLINE);
	await expect(ready(page)).toHaveCount(0);
	await expect(mapCanvas(page)).toHaveCount(0);
});

test('@webgl gives up on a style that never answers, and recovers on a retry', async ({
	page,
	probe
}) => {
	probe.tolerate({ errors: /The topographic map failed/ });
	await vectorTiles(page, served);
	const style = await styleRequests(page);
	await openMountain(page);

	await topoButton(page).click();
	await expect(loader(page)).toBeVisible();
	await expect(failure(page)).toBeVisible(PAST_THE_DEADLINE);

	await style.answerWith(styled(STYLE));
	await retry(page).click();

	await expect(ready(page)).toBeVisible();
	await expect(failure(page)).toHaveCount(0);
});

test('@webgl follows a move made while the map is still starting', async ({ page }) => {
	await vectorTiles(page, served);
	const style = await styleRequests(page);
	await openMountain(page);
	await topoButton(page).click();
	await expect.poll(style.requests).toBeGreaterThan(0);

	await explore(page).click();
	await expect(heading(page)).not.toHaveText(BARE_PEAK.name);
	await expect(loader(page)).toBeVisible();
	await style.answerWith(styled(STYLE));

	await expect(ready(page)).toBeVisible();
	const next = (await heading(page).textContent())!;
	await expect(region(page).getByRole('img', { name: new RegExp(`^${next}`) })).toBeVisible();
	await expect(mapCanvas(page)).toHaveCount(1);
});

test('@webgl leaves one live map after rapid switching between views', async ({ page, probe }) => {
	const tiles = await vectorTiles(page);
	await useStyle(page, STYLE);
	await openMountain(page);
	const contexts = await probe.contextsLive();

	for (let round = 0; round < 4; round += 1) {
		await topoButton(page).click();
		await expect(loader(page)).toBeVisible();
		await terrain(page).click();
		await expect(loader(page)).toHaveCount(0);
	}
	await topoButton(page).click();
	await tiles.answerWith(served);

	await expect(ready(page)).toBeVisible();
	await expect(mapCanvas(page)).toHaveCount(1);
	expect(await probe.contextsLive()).toBe(contexts + 1);
});

test('@webgl covers the topographic atlas until its first view is drawn', async ({ page }) => {
	const tiles = await vectorTiles(page);
	await useStyle(page, STYLE);
	await page.goto('/atlas');
	await expectReadyStage(page);

	await topoButton(page).click();
	await expect.poll(tiles.requests).toBeGreaterThan(0);
	await expect(atlasMap(page)).toBeVisible();
	await expect(loader(page)).toBeVisible();
	await expect(atlasMapReady(page)).toHaveCount(0);

	await tiles.answerWith(served);
	await expect(atlasMapReady(page)).toBeVisible();
	await expect(loader(page)).toHaveCount(0);

	await globeButton(page).click();
	await expect(atlasMap(page)).toHaveCount(0);
	await expect(loader(page)).toHaveCount(0);
});
