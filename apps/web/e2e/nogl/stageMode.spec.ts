import { expect, test, type Page } from '@playwright/test';
import { fixture, resetStub, serveMountain, useScenario } from '../ssr/support';

interface Named {
	slug: string;
	name: string;
}

// The stub's random answer is the first of its mountains that is not excluded, so Explore goes from
// Aconcagua to Bare Peak and back.
const ACONCAGUA = fixture<Named>('mountain-complete.json');
const BARE_PEAK = fixture<Named>('mountain-minimal.json');
const OLYMPUS = fixture<Named>('mountain-sparse.json');
const DAILY = fixture<{ mountain: Named }>('daily-mountain.json').mountain;
// Aconcagua's closest neighbour in the stub's catalog index; its other mountains are too far apart.
const EL_PLATA = {
	...ACONCAGUA,
	slug: 'cerro-el-plata',
	name: 'Cerro El Plata',
	coordinates: { latitude: -33.015925, longitude: -69.454922 },
	elevationMeters: 5968
};

const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
const FLAT_STYLE = { version: 8, name: 'e2e', sources: {}, layers: [] };

const VIEWPORTS = [
	['desktop', { width: 1280, height: 800 }],
	['mobile', { width: 390, height: 844 }]
] as const;

const terrainButton = (page: Page) => page.getByRole('button', { name: '3D terrain' });
const topoButton = (page: Page) => page.getByRole('button', { name: 'Topo map' });
const exploreButton = (page: Page) => page.getByRole('button', { name: /^Explore another/ });
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const mapOf = (page: Page, { name }: Named) =>
	page.getByRole('region', { name: `Topographic map around ${name}`, exact: true });

// The map's own rendering is not under test here, so it passes whether or not WebGL is available.
async function watch(page: Page) {
	const documents: string[] = [];
	const pageErrors: string[] = [];

	page.on('pageerror', (error) => pageErrors.push(error.message));
	page.on('request', (request) => {
		if (request.resourceType() === 'document') documents.push(request.url());
	});
	await page.route(
		(url) => url.hostname !== '127.0.0.1' && url.hostname !== 'localhost',
		(route) => route.abort('blockedbyclient')
	);
	await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));

	return { documents, pageErrors };
}

async function open(page: Page, mountain: Named, path = `/mountains/${mountain.slug}`) {
	await page.goto(path);
	await expect(heading(page)).toHaveText(mountain.name);
}

async function expectTopo(page: Page, mountain: Named) {
	await expect(heading(page)).toHaveText(mountain.name);
	await expect(topoButton(page)).toHaveAttribute('aria-pressed', 'true');
	await expect(mapOf(page, mountain)).toBeVisible();
	await expect(page.getByRole('region', { name: /^Topographic map around/ })).toHaveCount(1);
}

async function expectTerrain(page: Page, mountain: Named) {
	await expect(heading(page)).toHaveText(mountain.name);
	await expect(terrainButton(page)).toHaveAttribute('aria-pressed', 'true');
	await expect(page.getByRole('region', { name: /^Topographic map around/ })).toHaveCount(0);
}

async function search(page: Page, mountain: Named) {
	await page.getByRole('button', { name: 'Search mountains' }).click();
	await page.getByRole('combobox').fill(mountain.name);
	await page.getByRole('option', { name: new RegExp(mountain.name) }).click();
}

async function followNearby(page: Page, mountain: Named) {
	await page
		.getByRole('region', { name: 'Nearby mountains' })
		.getByRole('link', { name: new RegExp(mountain.name) })
		.click();
}

async function followHeaderLink(page: Page, name: 'Today' | 'Atlas') {
	const link = page.getByRole('banner').getByRole('link', { name, exact: true });
	if (!(await link.isVisible())) {
		await page.getByRole('button', { name: 'Menu' }).click();
	}
	await link.click();
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	await serveMountain(request, EL_PLATA);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

for (const [size, viewport] of VIEWPORTS) {
	test.describe(`@nogl the stage view across mountains on ${size}`, () => {
		test.use({ viewport });

		test('keeps the map through Explore, nearby, Search, Today and history', async ({ page }) => {
			const watched = await watch(page);
			await open(page, ACONCAGUA);
			await topoButton(page).click();
			await expectTopo(page, ACONCAGUA);

			await exploreButton(page).click();
			await expectTopo(page, BARE_PEAK);
			await search(page, ACONCAGUA);
			await expectTopo(page, ACONCAGUA);
			await followNearby(page, EL_PLATA);
			await expectTopo(page, EL_PLATA);
			await search(page, OLYMPUS);
			await expectTopo(page, OLYMPUS);
			await followHeaderLink(page, 'Today');
			await expectTopo(page, DAILY);
			await page.goBack();
			await expectTopo(page, OLYMPUS);
			await page.goForward();
			await expectTopo(page, DAILY);

			expect(watched.documents).toHaveLength(1);
			expect(watched.pageErrors).toEqual([]);
		});

		test('keeps 3D through Explore, nearby and Search', async ({ page }) => {
			const watched = await watch(page);
			await open(page, ACONCAGUA);

			await exploreButton(page).click();
			await expectTerrain(page, BARE_PEAK);
			await search(page, ACONCAGUA);
			await expectTerrain(page, ACONCAGUA);
			await followNearby(page, EL_PLATA);
			await expectTerrain(page, EL_PLATA);

			expect(watched.documents).toHaveLength(1);
			expect(watched.pageErrors).toEqual([]);
		});
	});
}

test.describe('@nogl the stage view', () => {
	test('is left as it was by an Explore request that fails', async ({ page, request }) => {
		const watched = await watch(page);
		await open(page, ACONCAGUA);
		await topoButton(page).click();
		await useScenario(request, 'server-error');

		await exploreButton(page).click();

		await expect(page.locator('main section').getByRole('alert')).toBeVisible();
		await expectTopo(page, ACONCAGUA);
		await expect(page).toHaveURL(new RegExp(`/mountains/${ACONCAGUA.slug}$`));
		expect(watched.pageErrors).toEqual([]);
	});

	test('starts in 3D on a direct link and on a reload', async ({ page }) => {
		await watch(page);
		await open(page, ACONCAGUA);
		await expectTerrain(page, ACONCAGUA);

		await topoButton(page).click();
		await exploreButton(page).click();
		await expectTopo(page, BARE_PEAK);
		await page.reload();

		await expectTerrain(page, BARE_PEAK);
	});

	test('is let go by the atlas, which offers no map', async ({ page }) => {
		const watched = await watch(page);
		await open(page, ACONCAGUA);
		await topoButton(page).click();
		await expectTopo(page, ACONCAGUA);

		await followHeaderLink(page, 'Atlas');

		await expect(page).toHaveURL(/\/atlas$/);
		await expect(topoButton(page)).toHaveCount(0);
		await expect(page.getByRole('region', { name: /^Topographic map around/ })).toHaveCount(0);
		await page.goBack();
		await expectTerrain(page, ACONCAGUA);
		expect(watched.pageErrors).toEqual([]);
	});
});
