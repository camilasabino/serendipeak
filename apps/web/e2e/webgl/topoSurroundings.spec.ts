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
const TRIGLAV = {
	...ACONCAGUA,
	slug: 'triglav',
	name: 'Triglav',
	coordinates: { latitude: 46.3782982, longitude: 13.8365822 },
	elevationMeters: 2864
};

const region = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
const marks = (page: Page) => region(page).locator('[data-nearby-slug]');
const mark = (page: Page, name: string) => marks(page).filter({ hasText: name });
const ready = (page: Page) => region(page).getByRole('button', { name: 'Zoom in on the map' });
const surroundings = (page: Page) =>
	region(page).getByRole('button', { name: 'View surroundings' });
const returnToSummit = (page: Page) =>
	region(page).getByRole('button', { name: 'Return to the summit' });
const summitDisc = (page: Page) => region(page).getByRole('img', { name: /summit/ });

interface Point {
	x: number;
	y: number;
}

async function centreOf(locator: Locator): Promise<Point> {
	const box = (await locator.boundingBox())!;

	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function apart(page: Page, neighbour: string): Promise<number> {
	const [a, b] = [await centreOf(summitDisc(page)), await centreOf(mark(page, neighbour))];

	return Math.hypot(a.x - b.x, a.y - b.y);
}

/** How far a point lies inside the map's frame, from its nearest edge. */
async function marginOf(page: Page, point: Point): Promise<number> {
	const frame = (await region(page).boundingBox())!;

	return Math.min(
		point.x - frame.x,
		frame.x + frame.width - point.x,
		point.y - frame.y,
		frame.y + frame.height - point.y
	);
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
}

/** Resolves once two reads of every place in `read` agree, so a transition has finished. */
async function settled(read: () => Promise<number[]>): Promise<number[]> {
	let last: number[] = [];
	await expect
		.poll(async () => {
			const now = await read();
			const same = now.length === last.length && now.every((value, i) => value === last[i]);
			last = now;

			return same;
		})
		.toBe(true);

	return last;
}

test.beforeEach(async ({ request, page }) => {
	await resetStub(request);
	await useScenario(request, 'catalog');
	for (const mountain of [MONT_BLANC, CERRO_TORRE, TRIGLAV]) {
		await serveMountain(request, mountain);
	}
	await page.setViewportSize(DESKTOP);
});

test.afterEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@webgl @lifecycle topographic surroundings', () => {
	test('frames the summit with the neighbours that fit, and returns to the summit', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		await expect(marks(page).first()).toBeAttached();

		await test.step('the action sits beside Return to the summit', async () => {
			await expect(surroundings(page)).toBeVisible();
			const [back, view] = await Promise.all([
				returnToSummit(page).boundingBox(),
				surroundings(page).boundingBox()
			]);
			expect(Math.abs(view!.x - back!.x)).toBeLessThan(1);
			expect(view!.y).toBeGreaterThan(back!.y);
			expect(view!.y - (back!.y + back!.height)).toBeLessThan(16);
		});

		const opening = await centreOf(summitDisc(page));

		await test.step('it takes the neighbour that fits and leaves the others at the edge', async () => {
			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'edge');
			await surroundings(page).click();

			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'summit');
			await expect(mark(page, 'Eiger')).toHaveAttribute('data-mode', 'edge');
			await expect(mark(page, 'Triglav')).toHaveAttribute('data-mode', 'edge');
			await settled(async () => {
				const point = await centreOf(mark(page, 'Matterhorn'));

				return [point.x, point.y];
			});
			expect(await marginOf(page, await centreOf(summitDisc(page)))).toBeGreaterThan(40);
			expect(await marginOf(page, await centreOf(mark(page, 'Matterhorn')))).toBeGreaterThan(40);
		});

		await test.step('Return to the summit restores the opening view', async () => {
			await returnToSummit(page).click();

			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'edge');
			await expect
				.poll(async () => {
					const point = await centreOf(summitDisc(page));

					return Math.hypot(point.x - opening.x, point.y - opening.y);
				})
				.toBeLessThan(1);
		});
	});

	test('keeps the frame through a resize, until the reader moves the map', async ({
		page,
		probe
	}) => {
		await open(page, probe, MONT_BLANC);
		await surroundings(page).click();
		await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'summit');
		const spread = () => apart(page, 'Matterhorn');
		await settled(async () => [await spread()]);
		const before = await spread();

		await test.step('a larger map is framed again, not left at the old zoom', async () => {
			await page.setViewportSize({ width: 1280, height: 800 });
			await expect.poll(spread).toBeGreaterThan(before * 1.15);
			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'summit');
		});

		await test.step('a map too small for any neighbour goes back to the summit and loses the action', async () => {
			await page.setViewportSize({ width: 390, height: 700 });

			await unfoldControls(page);
			await expect(surroundings(page)).toHaveCount(0);
			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'edge');
		});

		await test.step('a view the reader made is left alone by the next resize', async () => {
			await page.setViewportSize(DESKTOP);
			await expect(surroundings(page)).toBeVisible();
			await surroundings(page).click();
			await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'summit');
			await settled(async () => [await spread()]);

			const frame = (await region(page).boundingBox())!;
			const centre = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
			await page.mouse.move(centre.x, centre.y);
			await page.mouse.down();
			await page.mouse.move(centre.x - 40, centre.y - 25, { steps: 8 });
			await page.mouse.up();
			const moved = await settled(async () => [await spread()]);

			const widthBefore = (await region(page).boundingBox())!.width;
			await page.setViewportSize({ width: 880, height: 600 });
			await expect
				.poll(async () => (await region(page).boundingBox())!.width)
				.not.toBe(widthBefore);
			await settled(async () => [await spread()]);

			expect(Math.abs((await spread()) - moved[0]!)).toBeLessThan(1);
		});
	});

	test('is not offered for a summit with no neighbour close enough', async ({ page, probe }) => {
		await open(page, probe, TRIGLAV);

		await expect(zoomOutOf(page)).toBeVisible();
		await expect(surroundings(page)).toHaveCount(0);
		await expect(returnToSummit(page)).toBeVisible();
	});

	test('frames close summits at the opening zoom', async ({ page, probe }) => {
		await open(page, probe, CERRO_TORRE);
		await expect(mark(page, 'Fitz Roy')).toHaveAttribute('data-mode', 'summit');
		const before = await apart(page, 'Fitz Roy');

		await surroundings(page).click();
		await settled(async () => [await apart(page, 'Fitz Roy')]);

		expect(Math.abs((await apart(page, 'Fitz Roy')) - before)).toBeLessThan(1);
		await expect(mark(page, 'Fitz Roy')).toHaveAttribute('data-mode', 'summit');
	});

	test('reaches its frame at once when the reader prefers reduced motion', async ({
		page,
		probe
	}) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page, probe, MONT_BLANC);
		await expect(marks(page).first()).toBeAttached();

		await surroundings(page).click();
		// Two frames after the click: an eased move of half a second would still be on its way.
		await page.evaluate(
			() =>
				new Promise<void>((done) =>
					requestAnimationFrame(() => requestAnimationFrame(() => done()))
				)
		);

		await expect(mark(page, 'Matterhorn')).toHaveAttribute('data-mode', 'summit', {
			timeout: 250
		});
	});
});

function zoomOutOf(page: Page): Locator {
	return region(page).getByRole('button', { name: 'Zoom out on the map' });
}

test.describe('@webgl @lifecycle topographic surroundings on small screens', () => {
	test.use({ hasTouch: true, isMobile: true });

	for (const width of [320, 390]) {
		test(`keeps every control apart at ${width} px`, async ({ page, probe }) => {
			test.setTimeout(120_000);
			await page.setViewportSize({ width, height: 700 });
			await open(page, probe, CERRO_TORRE, { stageReady: false });
			await unfoldControls(page);
			await expect(surroundings(page)).toBeVisible();

			const buttons = region(page).getByRole('button');
			const boxes: { name: string; x: number; y: number; width: number; height: number }[] = [];
			for (const button of await buttons.all()) {
				const box = await button.boundingBox();
				if (box && box.width > 0) {
					boxes.push({ name: (await button.textContent())?.trim() ?? '', ...box });
				}
			}
			const frame = (await region(page).boundingBox())!;

			for (const box of boxes) {
				expect(box.x, box.name).toBeGreaterThanOrEqual(frame.x);
				expect(box.x + box.width, box.name).toBeLessThanOrEqual(frame.x + frame.width);
			}
			for (const [i, a] of boxes.entries()) {
				for (const b of boxes.slice(i + 1)) {
					const apartX = a.x + a.width <= b.x || b.x + b.width <= a.x;
					const apartY = a.y + a.height <= b.y || b.y + b.height <= a.y;
					expect(apartX || apartY, `${a.name} and ${b.name} overlap`).toBe(true);
				}
			}
		});
	}
});
