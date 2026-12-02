import type { Page } from '@playwright/test';
import { resetStub } from '../ssr/support';
import { ACONCAGUA, BARE_PEAK, DESKTOP, expect, expectReadyStage, test } from './support/stage';
import {
	FLAT_STYLE,
	inspect,
	inspectionCard,
	mapCanvas,
	markCenter,
	openTopo,
	ready,
	region,
	shownCoordinates,
	STYLE_URL
} from './support/topoMap';

interface Summit {
	slug: string;
	name: string;
	coordinates: { latitude: number; longitude: number };
}

const FROM = ACONCAGUA as unknown as Summit;
const TO = BARE_PEAK as unknown as Summit;

const exploreButton = (page: Page) => page.getByRole('button', { name: /^Explor/ });
const scale = (page: Page) => region(page).locator('.maplibregl-ctrl-scale');
const summitMarker = (page: Page, { name }: Summit) =>
	region(page).getByRole('img', { name: new RegExp(`^${name}`) });

async function expectCenteredOn(page: Page, summit: Summit) {
	await inspect(page).click();
	await markCenter(inspectionCard(page)).click();
	const center = await shownCoordinates(page);
	expect(center.latitude).toBeCloseTo(summit.coordinates.latitude, 3);
	expect(center.longitude).toBeCloseTo(summit.coordinates.longitude, 3);
	await inspect(page).click();
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test('@webgl Explore from the map opens the next summit in its own opening view', async ({
	page,
	probe
}) => {
	await page.setViewportSize(DESKTOP);
	await openTopo(page, probe, TO);
	const openingScale = await scale(page).textContent();

	await openTopo(page, probe, FROM);
	const contexts = await probe.contextsLive();
	await region(page).getByRole('button', { name: 'Zoom out on the map' }).click();
	await region(page).getByRole('button', { name: 'Zoom out on the map' }).click();
	await inspect(page).click();
	await markCenter(inspectionCard(page)).click();
	await expect(inspectionCard(page).locator('dd').first()).toBeVisible();

	await exploreButton(page).click();

	await expect(page.getByRole('heading', { level: 1 })).toHaveText(TO.name);
	await expect(summitMarker(page, TO)).toBeVisible();
	await expect(summitMarker(page, FROM)).toHaveCount(0);
	await expect(inspectionCard(page)).toHaveCount(0);
	await expect(inspect(page)).toHaveAttribute('aria-pressed', 'false');
	await expect(scale(page)).toHaveText(openingScale!);
	await expectCenteredOn(page, TO);
	await expect(mapCanvas(page)).toHaveCount(1);
	await expect(page.locator('.cesium-viewer')).toHaveCount(1);
	expect(await probe.contextsLive()).toBe(contexts);
});

test('@webgl Explore from the map does not wait for the covered 3D stage', async ({
	page,
	probe
}) => {
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)|assets\/1\/endpoint/ });
	await page.setViewportSize(DESKTOP);
	await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));
	// The terrain never answers, so the 3D stage never presents any mountain.
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route('https://api.cesium.com/v1/assets/1/endpoint**', async (route) => {
		await held;
		await route.abort('blockedbyclient');
	});
	await page.goto(`/mountains/${FROM.slug}`);
	await page.getByRole('button', { name: 'Topo map' }).click();
	await expect(ready(page)).toBeVisible({ timeout: 60_000 });

	await exploreButton(page).click();

	await expect(page.getByRole('heading', { level: 1 })).toHaveText(TO.name);
	await expect(exploreButton(page)).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByRole('button', { name: 'Reset view' })).toHaveCount(0);
	probe.tolerate({ errors: /./ });
	release();
});

test('@webgl Explore from the 3D stage stays busy until the camera arrives', async ({ page }) => {
	await page.setViewportSize(DESKTOP);
	await page.goto(`/mountains/${FROM.slug}`);
	await expectReadyStage(page);

	await exploreButton(page).click();

	await expect(page.getByRole('heading', { level: 1 })).toHaveText(TO.name);
	await expect(exploreButton(page)).toHaveAttribute('aria-busy', 'true');
	await expect(exploreButton(page)).toHaveAttribute('aria-busy', 'false', { timeout: 60_000 });
});
