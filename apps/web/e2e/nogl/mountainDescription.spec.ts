import { expect, test, type Locator, type Page } from '@playwright/test';
import { fixture, resetStub, serveMountain, useScenario } from '../ssr/support';

const COMPLETE = fixture<Record<string, unknown> & { slug: string; name: string; summary: string }>(
	'mountain-complete.json'
);

const WORDS_PER_PARAGRAPH = 50;
const PARAGRAPHS = 7;
const UNBREAKABLE = `https://example.org/${'long-path-segment/'.repeat(8)}`;

// Seven paragraphs of fifty words: exactly the limit of 350, with one word that has no break point.
const DESCRIPTION = Array.from({ length: PARAGRAPHS }, (_, paragraph) =>
	Array.from({ length: WORDS_PER_PARAGRAPH }, (_, word) =>
		paragraph === 0 && word === 10 ? UNBREAKABLE : `word${paragraph}x${word}`
	).join(' ')
).join('\n\n');

const DESCRIBED = {
	...COMPLETE,
	slug: 'described-peak',
	name: 'Described Peak',
	description: DESCRIPTION
};
const PATH = `/mountains/${DESCRIBED.slug}`;

const photograph = (page: Page) => page.locator('figure').first();
const summary = (page: Page) => page.getByText(DESCRIBED.summary, { exact: true });
const facts = (page: Page) => page.locator('dl');
const firstParagraph = (page: Page) => page.getByText(/^word0x0 /);
const lastParagraph = (page: Page) => page.getByText(/^word6x0 /);
const explore = (page: Page) => page.getByRole('button', { name: /^Explore another/ });
const toggle = (page: Page, name: 'Read more' | 'Show less') =>
	page.getByRole('button', { name, exact: true });
const attribution = (page: Page) => page.getByText('About this photo');
const nearby = (page: Page) => page.getByRole('region', { name: 'Nearby mountains' });

async function top(locator: Locator) {
	const box = await locator.boundingBox();
	expect(box).not.toBeNull();
	return box!.y;
}

async function expectInOrder(...locators: Locator[]) {
	const tops = [];
	for (const locator of locators) {
		tops.push(await top(locator));
	}
	expect(tops).toEqual([...tops].sort((a, b) => a - b));
	expect(new Set(tops).size).toBe(tops.length);
}

/** Nearby mountains close the column of the geography, their distances against its right edge. */
async function expectNearbyUnderFacts(page: Page) {
	const column = (await facts(page).boundingBox())!;
	const list = (await nearby(page).boundingBox())!;
	const link = (await nearby(page).getByRole('link').first().boundingBox())!;

	expect(list.x).toBeCloseTo(column.x, 0);
	expect(list.width).toBeCloseTo(column.width, 0);
	expect(list.y).toBeGreaterThanOrEqual(column.y + column.height);
	expect(link.x + link.width).toBeCloseTo(column.x + column.width, 0);
}

/** Explore stays at the foot of the desktop sheet, so it is in its own place only at the end. */
async function scrollSheetToEnd(page: Page) {
	await page
		.locator('#stage-details')
		.evaluate((element) => element.scrollTo(0, element.scrollHeight));
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
	await serveMountain(request, DESCRIBED);
});

test.describe('@nogl mountain description', () => {
	test('reads photograph, summary, description, facts and Explore on a phone', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(PATH);
		await toggle(page, 'Read more').click();

		await expectInOrder(
			photograph(page),
			summary(page),
			firstParagraph(page),
			lastParagraph(page),
			facts(page),
			explore(page)
		);
		await expect(attribution(page)).toBeVisible();
	});

	test('reads photograph, summary, description, facts and Explore on desktop', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(PATH);
		await toggle(page, 'Read more').click();
		await scrollSheetToEnd(page);

		await expectInOrder(
			photograph(page),
			summary(page),
			firstParagraph(page),
			lastParagraph(page),
			facts(page),
			explore(page)
		);
	});

	test('grows each column on its own where the photograph stands beside the text', async ({
		page,
		request
	}) => {
		await useScenario(request, 'catalog');
		await page.setViewportSize({ width: 768, height: 1024 });
		await page.goto(PATH);
		const below = async () => (await top(facts(page))) - (await top(photograph(page)));
		const collapsed = await below();

		await toggle(page, 'Read more').click();

		const place = async (locator: Locator) => (await locator.boundingBox())!;
		const photo = await place(photograph(page));
		const lede = await place(summary(page));
		const figures = await place(facts(page));
		const last = await place(lastParagraph(page));
		const onwards = await place(explore(page));
		expect(await below()).toBeCloseTo(collapsed, 0);
		expect(figures.x).toBeCloseTo(photo.x, 0);
		expect(lede.x).toBeGreaterThanOrEqual(photo.x + photo.width);
		expect(onwards.y).toBeGreaterThan(Math.max(figures.y + figures.height, last.y + last.height));
		await expectNearbyUnderFacts(page);
	});

	test('widens the desktop sheet, hides it and restores it, keeping the reading place', async ({
		page,
		request
	}) => {
		await useScenario(request, 'catalog');
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(PATH);
		await toggle(page, 'Read more').click();
		const sheet = page.locator('#stage-details');
		const widen = page.getByRole('button', { name: 'Wide panel' });
		const hide = page.getByRole('button', { name: 'Mountain details' });
		const cover = () =>
			sheet.evaluate((element) => getComputedStyle(element).getPropertyValue('--stage-cover'));
		const widthOf = async (locator: Locator) => (await locator.boundingBox())!.width;
		const read = page.getByText(/^word3x0 /);
		await read.evaluate((element) => element.scrollIntoView({ block: 'start' }));
		const place = () =>
			read.evaluate(
				(element) =>
					element.getBoundingClientRect().top -
					element.closest('#stage-details')!.getBoundingClientRect().top
			);
		const before = await place();

		await widen.click();

		await expect(widen).toHaveAttribute('aria-pressed', 'true');
		// Scripts that keep clear of the sheet parse this, so it has to resolve to a length.
		await expect.poll(cover).toBe('720px');
		await expect.poll(() => widthOf(sheet)).toBeCloseTo(700, 0);
		const photo = (await photograph(page).boundingBox())!;
		expect((await read.boundingBox())!.x).toBeGreaterThanOrEqual(photo.x + photo.width);
		expect(Math.abs((await place()) - before)).toBeLessThan(2);
		const column = (await sheet.locator('[data-story]').boundingBox())!;
		const onwards = (await page.getByRole('button', { name: 'Explore another' }).boundingBox())!;
		expect(onwards.x).toBeCloseTo(column.x, 0);
		expect(onwards.width).toBeCloseTo(column.width, 0);
		await expectNearbyUnderFacts(page);

		await hide.click();
		await expect(sheet).toBeHidden();
		await expect.poll(cover).toBe('0px');
		await hide.click();
		await expect.poll(cover).toBe('720px');
		expect(Math.abs((await place()) - before)).toBeLessThan(2);

		await widen.click();
		await expect.poll(cover).toBe('420px');
		expect(Math.abs((await place()) - before)).toBeLessThan(2);
	});

	test('keeps the summary larger than the description', async ({ page }) => {
		await page.goto(PATH);

		const size = (locator: Locator) =>
			locator.evaluate((element) => parseFloat(getComputedStyle(element).fontSize));

		expect(await size(summary(page))).toBeGreaterThan(await size(firstParagraph(page)));
	});

	test('scrolls the desktop sheet on its own and never the page', async ({ page }) => {
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto(PATH);
		await toggle(page, 'Read more').click();

		const sheet = await lastParagraph(page).evaluate((element) => {
			let scroller: Element | null = element;
			while (scroller && !/(auto|scroll)/.test(getComputedStyle(scroller).overflowY)) {
				scroller = scroller.parentElement;
			}
			return scroller
				? { scrollable: scroller.scrollHeight > scroller.clientHeight, found: true }
				: { scrollable: false, found: false };
		});
		expect(sheet).toEqual({ found: true, scrollable: true });

		await explore(page).scrollIntoViewIfNeeded();
		expect(await page.evaluate(() => scrollY)).toBe(0);
		await expect(explore(page)).toBeInViewport();
	});

	test('scrolls the phone page naturally down to Explore', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(PATH);
		await toggle(page, 'Read more').click();

		await explore(page).scrollIntoViewIfNeeded();

		expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);
		await expect(explore(page)).toBeInViewport();
	});

	for (const [width, height] of [
		[320, 640],
		[390, 844],
		[768, 1024],
		[1440, 900]
	] as const) {
		test(`has no horizontal overflow with 350 words at ${width}×${height}`, async ({ page }) => {
			await page.setViewportSize({ width, height });
			await page.goto(PATH);
			await toggle(page, 'Read more').click();

			expect(
				await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
			).toBeLessThanOrEqual(0);

			const paragraphs = page.locator('section p', { hasText: /^word\d/ });
			expect(await paragraphs.count()).toBe(PARAGRAPHS);
			for (let index = 0; index < PARAGRAPHS; index++) {
				const overflow = await paragraphs
					.nth(index)
					.evaluate((element) => element.scrollWidth - element.clientWidth);
				expect(overflow, `paragraph ${index}`).toBeLessThanOrEqual(0);
			}
		});
	}

	test('shows the first paragraph and Read more, with Explore below, until expanded', async ({
		page
	}) => {
		await page.goto(PATH);

		await expect(firstParagraph(page)).toBeVisible();
		await expect(lastParagraph(page)).toBeHidden();
		await expect(toggle(page, 'Read more')).toHaveAttribute('aria-expanded', 'false');
		await scrollSheetToEnd(page);
		await expectInOrder(firstParagraph(page), toggle(page, 'Read more'), explore(page));
	});

	test('expands every paragraph and collapses back with the keyboard, keeping focus', async ({
		page
	}) => {
		await page.goto(PATH);

		await toggle(page, 'Read more').focus();
		await page.keyboard.press('Enter');

		await expect(lastParagraph(page)).toBeVisible();
		await expect(toggle(page, 'Show less')).toBeFocused();
		await expect(toggle(page, 'Show less')).toHaveAttribute('aria-expanded', 'true');
		await scrollSheetToEnd(page);
		await expectInOrder(lastParagraph(page), toggle(page, 'Show less'), explore(page));

		await page.keyboard.press('Space');

		await expect(lastParagraph(page)).toBeHidden();
		await expect(toggle(page, 'Read more')).toBeFocused();
		await expect(toggle(page, 'Read more')).toBeInViewport();
		await expect(firstParagraph(page)).toBeVisible();
	});

	test('keeps the control in view after collapsing on a phone', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(PATH);
		await toggle(page, 'Read more').click();
		await toggle(page, 'Show less').scrollIntoViewIfNeeded();
		await toggle(page, 'Show less').click();

		await expect(toggle(page, 'Read more')).toBeInViewport();
		expect((await toggle(page, 'Read more').boundingBox())!.height).toBeGreaterThanOrEqual(44);
	});

	test('starts collapsed again on another mountain', async ({ page, request }) => {
		const other = { ...DESCRIBED, slug: 'other-peak', name: 'Other Peak' };
		await serveMountain(request, other);
		await page.goto(PATH);
		await toggle(page, 'Read more').click();
		await expect(lastParagraph(page)).toBeVisible();

		await page.goto(`/mountains/${other.slug}`);

		await expect(toggle(page, 'Read more')).toHaveAttribute('aria-expanded', 'false');
		await expect(lastParagraph(page)).toBeHidden();
	});

	for (const [width, height] of [
		[390, 844],
		[1440, 900]
	] as const) {
		test(`sets the summary to the same width as the facts at ${width}×${height}`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height });
			await page.goto(PATH);

			const widthOf = async (locator: Locator) => (await locator.boundingBox())!.width;
			expect(await widthOf(summary(page))).toBeCloseTo(await widthOf(facts(page)), 0);
		});
	}
});
