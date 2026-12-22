import type { Page } from '@playwright/test';
import { resetStub, useScenario } from '../ssr/support';
import {
	ACONCAGUA,
	DESKTOP,
	atlasLook,
	expect,
	expectReadyStage,
	framesPass,
	test
} from './support/stage';

const FACES = ['mx', 'my', 'mz', 'px', 'py', 'pz'];

// Records every request for a sky box face, whatever its answer, from before the first navigation.
function watchSkyBox(page: Page) {
	const requested: string[] = [];
	const answers: { url: string; status: number; type: string }[] = [];
	page.on('request', (request) => {
		if (request.url().includes('tycho2t3_80_')) {
			requested.push(new URL(request.url()).pathname);
		}
	});
	page.on('response', (response) => {
		if (response.url().includes('tycho2t3_80_')) {
			answers.push({
				url: new URL(response.url()).pathname,
				status: response.status(),
				type: response.headers()['content-type'] ?? ''
			});
		}
	});
	return { requested, answers };
}

async function expectWebpFacesOnly(page: Page, watched: ReturnType<typeof watchSkyBox>) {
	await expectReadyStage(page);
	// The faces load with the first frames that draw the sky, which can follow the ready signal.
	await expect.poll(() => watched.answers.length, { timeout: 30_000 }).toBe(6);
	// A face that did not decode would stop the render loop and surface as a stage failure.
	await framesPass(page, 15);
	await expect(page.locator('main [role="alert"]')).toHaveCount(0);

	expect(watched.requested.map((path) => path.split('/').at(-1)).sort()).toEqual(
		FACES.map((face) => `tycho2t3_80_${face}.webp`)
	);
	for (const answer of watched.answers) {
		expect(answer.url).toMatch(
			/^\/cesium\/[^/]+\/Assets\/Textures\/SkyBox\/tycho2t3_80_\w+\.webp$/
		);
		expect(answer.status, answer.url).toBe(200);
		expect(answer.type, answer.url).toBe('image/webp');
	}
}

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl @lifecycle sky box', () => {
	test('draws a mountain page from six WebP faces and never asks for the JPEG ones', async ({
		page
	}) => {
		const watched = watchSkyBox(page);
		await page.setViewportSize(DESKTOP);
		await page.goto(`/mountains/${ACONCAGUA.slug}`);

		await expectWebpFacesOnly(page, watched);
	});

	test('keeps the atlas look over the same faces', async ({ page, request }) => {
		const watched = watchSkyBox(page);
		await page.setViewportSize(DESKTOP);
		await useScenario(request, 'catalog');
		await page.goto('/atlas');

		await expectWebpFacesOnly(page, watched);
		await expect
			.poll(() => atlasLook(page))
			.toMatchObject({ listening: true, skyBoxShown: true, intensity: 1 });
	});
});
