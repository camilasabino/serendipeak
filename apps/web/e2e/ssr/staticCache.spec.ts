import { expect, test } from '@playwright/test';
import { readCesiumAssets } from '../../src/config/cesiumAssets';

const IMMUTABLE = 'public, max-age=31536000, immutable';
const STABLE_NAME = 'public, max-age=86400, stale-while-revalidate=604800';

// The build under test published this revision: `npm run build` copies the assets first.
const { baseUrl } = readCesiumAssets(process.cwd());

for (const path of [
	`${baseUrl}Widgets/widgets.css`,
	`${baseUrl}Workers/createVerticesFromHeightmap.js`,
	`${baseUrl}Assets/approximateTerrainHeights.json`,
	`${baseUrl}Assets/Textures/SkyBox/tycho2t3_80_px.webp`,
	'/fonts/v1/archivo-latin.woff2',
	'/relief/v1/plan/k2.avif'
]) {
	test(`${path} is cached as immutable`, async ({ request }) => {
		const response = await request.get(path);

		expect(response.status()).toBe(200);
		expect(response.headers()['cache-control']).toBe(IMMUTABLE);
		expect(response.headers()['x-content-type-options']).toBe('nosniff');
	});
}

for (const path of [
	'/brand/serendipeak-mark.png',
	'/about/camila-glacier-trail-540.webp',
	'/brand/pass-favicon.svg',
	'/favicon.ico'
]) {
	test(`${path} is reused for a day`, async ({ request }) => {
		const response = await request.get(path);

		expect(response.status()).toBe(200);
		expect(response.headers()['cache-control']).toBe(STABLE_NAME);
	});
}

// During a rollout an old instance can be asked for a revision it does not have yet. Cesium's own
// JPEG sky box faces are not published at all: the WebP ones take their place.
for (const path of [
	`${baseUrl}missing.js`,
	`${baseUrl}Assets/Textures/SkyBox/tycho2t3_80_px.jpg`,
	'/cesium/Widgets/widgets.css',
	'/brand/missing.png'
]) {
	test(`${path} is not found and not stored`, async ({ request }) => {
		const response = await request.get(path);

		expect(response.status()).toBe(404);
		expect(response.headers()['cache-control']).toContain('no-store');
	});
}
