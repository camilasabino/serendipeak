import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixture, resetStub, useScenario } from '../ssr/support';

interface Named {
	slug: string;
	name: string;
	summary: string;
}

const ACONCAGUA = fixture<Named>('mountain-complete.json');
const PERMALINK = `/mountains/${ACONCAGUA.slug}`;
const RANDOM_ENDPOINT = '**/api/v1/mountains/random**';

const explore = (page: Page) => page.getByRole('button', { name: /^Explore another|^Exploring/ });

async function box(locator: Locator) {
	const result = await locator.boundingBox();
	expect(result).not.toBeNull();
	return result!;
}

async function holdRandom(page: Page) {
	let release!: () => void;
	const gate = new Promise<void>((resolve) => (release = resolve));
	await page.route(RANDOM_ENDPOINT, async (route) => {
		await gate;
		await route.continue();
	});

	return release;
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

test.describe('@nogl Explore another in the sheet', () => {
	test('is the primary action, always in view at the foot of the sheet', async ({ page }) => {
		await page.setViewportSize({ width: 1280, height: 800 });
		await page.goto(PERMALINK);

		const sheet = page.locator('#stage-details');
		const before = await box(explore(page));
		const card = await box(sheet);

		expect(before.width).toBeGreaterThan(card.width * 0.85);
		expect(before.height).toBeGreaterThanOrEqual(56);
		expect(card.y + card.height - (before.y + before.height)).toBeLessThanOrEqual(24);

		await sheet.evaluate((element) => element.scrollTo(0, element.scrollHeight));

		expect(await box(explore(page))).toEqual(before);
		const facts = await box(page.locator('main section dl'));
		expect(before.y).toBeGreaterThanOrEqual(facts.y + facts.height);
		await expect(page.getByText('Data sources')).toHaveCount(0);
		await expect(explore(page)).toHaveCSS('border-radius', '999px');
	});

	test('reads photograph, lede, facts, then the action on a phone, at the sheet gutters', async ({
		page
	}) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(PERMALINK);

		const photo = await box(page.locator('main section figure').first());
		const lede = await box(page.getByText(ACONCAGUA.summary, { exact: true }));
		const facts = await box(page.locator('main section dl'));
		const button = await box(explore(page));

		expect(lede.y).toBeGreaterThanOrEqual(photo.y + photo.height);
		expect(facts.y).toBeGreaterThanOrEqual(lede.y + lede.height);
		expect(button.y).toBeGreaterThanOrEqual(facts.y + facts.height);
		expect(button.x).toBe(facts.x);
		expect(button.width).toBeCloseTo(facts.width, 0);
	});

	test('keeps the action after the facts in keyboard order', async ({ page }) => {
		await page.goto(PERMALINK);

		const order = await page.evaluate(() => {
			const focusable = [
				...document.querySelectorAll<HTMLElement>('main a[href], main button, main summary')
			];
			const index = (match: (element: HTMLElement) => boolean) => focusable.findIndex(match);
			return {
				coordinates: index((element) =>
					/Google Maps/.test(element.getAttribute('aria-label') ?? '')
				),
				explore: index((element) => /^Explore another/.test(element.textContent ?? ''))
			};
		});

		expect(order.coordinates).toBeGreaterThan(-1);
		expect(order.explore).toBeGreaterThan(order.coordinates);
	});

	test('is met by a keyboard in the order it is seen, also after the window changes', async ({
		page,
		request
	}) => {
		await useScenario(request, 'catalog');
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(PERMALINK);
		const coordinates = page.getByRole('link', { name: /Google Maps/ });
		const nearest = page
			.getByRole('region', { name: 'Nearby mountains' })
			.getByRole('link')
			.first();

		// Only on a phone does Explore come first: in two columns the nearby mountains close one of them.
		for (const [width, height, exploreFirst] of [
			[1440, 900, false],
			[390, 844, true],
			[768, 1024, false],
			[1280, 440, false],
			[1440, 900, false]
		] as const) {
			await page.setViewportSize({ width, height });
			const [first, second] = exploreFirst ? [explore(page), nearest] : [nearest, explore(page)];

			// The page hears of the new width a frame after the window does.
			await expect(async () => {
				await coordinates.focus();
				await page.keyboard.press('Tab');
				await expect(first, `${width}×${height}`).toBeFocused({ timeout: 500 });
			}).toPass();

			await page
				.locator('#stage-details')
				.evaluate((element) => element.scrollTo(0, element.scrollHeight));
			const above = await box(first);
			const below = await box(second);
			expect(above.y + above.height, `${width}×${height}`).toBeLessThanOrEqual(below.y);
		}
	});

	test('uses the ochre action colours, with a dark disc around the arrow', async ({ page }) => {
		await page.goto(PERMALINK);

		const colours = await explore(page).evaluate((button) => {
			const disc = button.querySelector('span[aria-hidden="true"]')!;
			return {
				background: getComputedStyle(button).backgroundColor,
				label: getComputedStyle(button).color,
				disc: getComputedStyle(disc).backgroundColor,
				arrow: getComputedStyle(disc).color,
				font: getComputedStyle(button).fontSize
			};
		});

		expect(colours).toEqual({
			background: 'rgb(224, 142, 71)',
			label: 'rgb(26, 15, 6)',
			disc: 'rgb(24, 23, 27)',
			arrow: 'rgb(240, 162, 102)',
			font: '18px'
		});
	});

	test('lightens on hover and moves the arrow disc 0.25 rem', async ({ page }) => {
		await page.goto(PERMALINK);
		const disc = explore(page).locator('span[aria-hidden="true"]');

		await explore(page).hover();

		await expect(explore(page)).toHaveCSS('background-color', 'rgb(240, 162, 102)');
		await expect
			.poll(() =>
				disc.evaluate((element) => new DOMMatrix(getComputedStyle(element).transform).m41)
			)
			.toBe(-4);
	});

	test('keeps the arrow still under reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.goto(PERMALINK);

		await explore(page).hover();

		await expect(explore(page)).toHaveCSS('background-color', 'rgb(240, 162, 102)');
		await expect(explore(page).locator('span[aria-hidden="true"]')).toHaveCSS('transform', 'none');
		await expect(explore(page)).toHaveCSS('transition-duration', '0s');
	});

	test('shows an ochre focus ring on keyboard focus', async ({ page }) => {
		await page.goto(PERMALINK);

		for (let presses = 0; presses < 30; presses += 1) {
			await page.keyboard.press('Tab');
			if (await explore(page).evaluate((element) => element === document.activeElement)) break;
		}

		await expect(explore(page)).toBeFocused();
		const ring = await explore(page).evaluate((button) => {
			const style = getComputedStyle(button);
			return { style: style.outlineStyle, width: style.outlineWidth, color: style.outlineColor };
		});
		expect(ring).toEqual({ style: 'solid', width: '2px', color: 'rgb(224, 142, 71)' });
	});

	test('shows its busy state, keeps its size and its sweep stops under reduced motion', async ({
		page
	}) => {
		const release = await holdRandom(page);
		await page.goto(PERMALINK);
		await explore(page).scrollIntoViewIfNeeded();
		const before = await box(explore(page));

		await explore(page).click();

		await expect(explore(page)).toHaveAttribute('aria-busy', 'true');
		await expect(explore(page)).toHaveCSS('cursor', 'progress');
		await expect(explore(page)).toHaveCSS('background-color', 'rgb(224, 142, 71)');
		const sweep = await explore(page).evaluate((button) => {
			const style = getComputedStyle(button, '::after');
			return { animation: style.animationName, content: style.content };
		});
		expect(sweep.animation).not.toBe('none');
		expect(sweep.content).toBe('""');
		expect(await box(explore(page))).toEqual(before);
		release();
		await expect(page).toHaveURL(/\/mountains\/(?!aconcagua)/);
	});

	test('replaces the sweep with a still line under reduced motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		const release = await holdRandom(page);
		await page.goto(PERMALINK);

		await explore(page).click();

		await expect(explore(page)).toHaveAttribute('aria-busy', 'true');
		await expect(async () => {
			const animation = await explore(page).evaluate(
				(button) => getComputedStyle(button, '::after').animationName
			);
			expect(animation).toBe('none');
		}).toPass();
		release();
	});

	test('shows a failure beside the button with an icon, without moving the button', async ({
		page,
		request
	}) => {
		await page.goto(PERMALINK);
		await explore(page).scrollIntoViewIfNeeded();
		const before = await box(explore(page));
		await useScenario(request, 'server-error');

		await explore(page).click();

		const alert = page.locator('main section').getByRole('alert');
		await expect(alert).toHaveText('Another mountain could not be loaded. Try again.');
		await expect(alert.locator('svg[aria-hidden="true"]')).toHaveCount(1);
		const placed = await box(alert);
		expect(placed.y + placed.height).toBeLessThanOrEqual(before.y);
		expect(await box(explore(page))).toEqual(before);
		await expect(explore(page)).toHaveAttribute('aria-busy', 'false');
	});

	for (const [width, height] of [
		[1440, 900],
		[1280, 800],
		[1280, 720],
		[960, 540],
		[390, 844],
		[375, 667],
		[320, 568]
	] as const) {
		test(`is reachable by scrolling, uncovered and within the viewport width at ${width}×${height}`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height });
			await page.goto(PERMALINK);

			await explore(page).evaluate((element) => element.scrollIntoView({ block: 'center' }));

			await expect(explore(page)).toBeInViewport({ ratio: 1 });
			const button = await box(explore(page));
			expect(button.x).toBeGreaterThanOrEqual(0);
			expect(button.x + button.width).toBeLessThanOrEqual(width);
			const covered = await explore(page).evaluate((element) => {
				const rect = element.getBoundingClientRect();
				const top = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
				return top !== null && !element.contains(top);
			});
			expect(covered).toBe(false);
			const overflow = await page.evaluate(
				() => document.documentElement.scrollWidth - document.documentElement.clientWidth
			);
			expect(overflow).toBeLessThanOrEqual(0);
		});
	}
});
