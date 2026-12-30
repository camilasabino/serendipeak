import type { Locator, Page } from '@playwright/test';
import { resetStub, serveMountain, useScenario } from '../ssr/support';
import {
	ACONCAGUA,
	DESKTOP,
	expect,
	expectReadyStage,
	test,
	unfoldControls,
	type StageProbe
} from './support/stage';

const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
const FLAT_STYLE = {
	version: 8,
	name: 'e2e',
	sources: {},
	layers: [{ id: 'ground', type: 'background', paint: { 'background-color': '#2b3a2f' } }]
};

interface Place {
	latitude: number;
	longitude: number;
}

const MONT_BLANC = {
	...ACONCAGUA,
	slug: 'mont-blanc',
	name: 'Mont Blanc',
	coordinates: { latitude: 45.8327056, longitude: 6.8651706 },
	elevationMeters: 4807
};
const CERRO_TORRE = {
	...ACONCAGUA,
	slug: 'cerro-torre',
	name: 'Cerro Torre',
	coordinates: { latitude: -49.2906, longitude: -73.09901 },
	elevationMeters: 3133
};
const PLACES: Record<string, Place> = {
	Eiger: { latitude: 46.5776321, longitude: 8.0054694 },
	Matterhorn: { latitude: 45.9764263, longitude: 7.6586024 },
	Triglav: { latitude: 46.3782982, longitude: 13.8365822 },
	'Fitz Roy': { latitude: -49.2712498, longitude: -73.0432115 }
};

const region = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
const marks = (page: Page) => region(page).locator('[data-nearby-slug]');
const mark = (page: Page, name: string) => marks(page).filter({ hasText: name });
const ready = (page: Page) => region(page).getByRole('button', { name: 'Zoom in on the map' });

const mercatorY = (latitude: number) =>
	Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360));

/** The screen angle, clockwise from pointing right, from one place to another on a north-up map. */
function northUpAngle(from: Place, to: Place): number {
	const dx = ((to.longitude - from.longitude) * Math.PI) / 180;
	const dy = -(mercatorY(to.latitude) - mercatorY(from.latitude));

	return (Math.atan2(dy, dx) * 180) / Math.PI;
}

function turnBetween(a: number, b: number): number {
	const turn = Math.abs(a - b) % 360;

	return Math.min(turn, 360 - turn);
}

async function arrowAngle(link: Locator): Promise<number> {
	return link.locator('[data-arrow]').evaluate((arrow) => {
		const match = /rotate\((-?[\d.]+)deg\)/.exec((arrow as SVGElement).style.transform);

		return Number(match![1]);
	});
}

async function open(
	page: Page,
	probe: StageProbe,
	mountain: { slug: string },
	{ stageReady = true } = {}
) {
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
	await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));
	await page.goto(`/mountains/${mountain.slug}`);
	if (stageReady) {
		await expectReadyStage(page);
	}
	await page.getByRole('button', { name: 'Topo map' }).click();
	await expect(ready(page)).toBeVisible({ timeout: 60_000 });
	await expect(marks(page).first()).toBeAttached();
}

async function modeOf(link: Locator): Promise<string | null> {
	return link.getAttribute('data-mode');
}

test.beforeEach(async ({ request, page }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	await serveMountain(request, MONT_BLANC);
	await serveMountain(request, CERRO_TORRE);
	await page.setViewportSize(DESKTOP);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl @lifecycle topographic nearby mountains', () => {
	test('points to the summits past the edge at their true direction, and follows the zoom', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);

		await test.step('an edge chip points toward each neighbour past the map, at the true angle', async () => {
			for (const name of ['Eiger', 'Matterhorn', 'Triglav']) {
				const link = mark(page, name);
				await expect(link).toHaveAttribute('data-mode', 'edge');
				const expected = northUpAngle(MONT_BLANC.coordinates, PLACES[name]!);
				expect(turnBetween(await arrowAngle(link), expected), name).toBeLessThan(1);
				const chip = (await link.locator('[data-part="chip"]').boundingBox())!;
				const frame = (await region(page).boundingBox())!;
				expect(chip.x).toBeGreaterThanOrEqual(frame.x);
				expect(chip.x + chip.width).toBeLessThanOrEqual(frame.x + frame.width);
				expect(chip.y).toBeGreaterThanOrEqual(frame.y);
				expect(chip.y + chip.height).toBeLessThanOrEqual(frame.y + frame.height);
			}
			await expect(mark(page, 'Eiger')).toContainText('3,970');
		});

		await test.step('zooming out brings summits onto the map, where each stands', async () => {
			const zoomOut = region(page).getByRole('button', { name: 'Zoom out on the map' });
			for (let step = 0; step < 4; step += 1) {
				await zoomOut.click();
			}
			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'summit');
		});

		await test.step('the unit preference rewords the chips', async () => {
			await page
				.getByRole('group', { name: 'Units' })
				.getByRole('button', { name: 'Imperial, feet' })
				.click();
			await expect(mark(page, 'Matterhorn')).toContainText(/ft/);
		});

		await test.step('hiding the markers takes every one away', async () => {
			await region(page).getByRole('button', { name: 'Hide mountain markers' }).click();
			await expect(marks(page)).toHaveCount(0);
		});
	});

	test('marks a neighbour where its summit stands when the map shows it', async ({
		page,
		probe
	}) => {
		await open(page, probe, CERRO_TORRE);

		await expect(mark(page, 'Fitz Roy')).toHaveAttribute('data-mode', 'summit');
		await expect(mark(page, 'Fitz Roy').locator('[data-part="label"]')).toBeVisible();
		expect(await modeOf(mark(page, 'Fitz Roy'))).toBe('summit');
	});

	test('appears and disappears as panning moves a summit across the edge', async ({
		page,
		probe
	}) => {
		await open(page, probe, CERRO_TORRE);
		await expect(mark(page, 'Fitz Roy')).toHaveAttribute('data-mode', 'summit');

		const frame = (await region(page).boundingBox())!;
		const centre = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
		await page.mouse.move(centre.x, centre.y);
		await page.mouse.down();
		await page.mouse.move(centre.x - 600, centre.y, { steps: 12 });
		await page.mouse.up();

		await expect(mark(page, 'Fitz Roy')).toHaveAttribute('data-mode', 'edge');
	});
});

test.describe('@webgl @lifecycle one-finger map interaction on touch screens', () => {
	test.use({ hasTouch: true, isMobile: true });

	async function swipe(page: Page, from: { x: number; y: number }, dx: number) {
		const cdp = await page.context().newCDPSession(page);
		const point = (x: number) => [{ x, y: from.y, id: 1 }];
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: point(from.x) });
		for (let step = 1; step <= 10; step += 1) {
			await cdp.send('Input.dispatchTouchEvent', {
				type: 'touchMove',
				touchPoints: point(from.x + (dx * step) / 10)
			});
		}
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await cdp.detach();
	}

	const summit = async (page: Page) => {
		const box = (await region(page)
			.getByRole('img', { name: /summit/ })
			.boundingBox())!;

		return box.x + box.width / 2;
	};

	test('one finger moves the map only once asked, and the page scrolls again after', async ({
		page,
		probe
	}) => {
		test.setTimeout(120_000);
		await page.setViewportSize({ width: 390, height: 844 });
		// The 3D stage's own controls are not under test, and its loader is slow on a software renderer.
		await open(page, probe, CERRO_TORRE, { stageReady: false });
		const frame = (await region(page).boundingBox())!;
		const start = { x: frame.x + frame.width * 0.7, y: frame.y + frame.height * 0.45 };
		const opening = await summit(page);

		await test.step('one finger leaves the map alone by default', async () => {
			await swipe(page, start, -120);
			expect(Math.abs((await summit(page)) - opening)).toBeLessThan(1);
		});

		await test.step('the control hands one finger to the map', async () => {
			await unfoldControls(page);
			await region(page).getByRole('button', { name: 'Move the map with one finger' }).click();
			await expect(
				region(page).getByRole('button', { name: 'Scroll the page with one finger' })
			).toBeVisible();
			await swipe(page, start, -120);
			await expect.poll(async () => (await summit(page)) - opening).toBeLessThan(-60);
		});

		await test.step('and takes it back', async () => {
			await unfoldControls(page);
			await region(page).getByRole('button', { name: 'Scroll the page with one finger' }).click();
			const before = await summit(page);
			await swipe(page, start, 120);
			expect(Math.abs((await summit(page)) - before)).toBeLessThan(1);
		});

		await test.step('fullscreen keeps one finger on the map without the control', async () => {
			await unfoldControls(page);
			await region(page).getByRole('button', { name: 'Enter fullscreen' }).click();
			// Folded controls are hidden from role queries, so they are opened before looking.
			await unfoldControls(page);
			await expect(region(page).getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
			await expect(region(page).getByRole('button', { name: /one finger/ })).toHaveCount(0);
		});
	});
});
