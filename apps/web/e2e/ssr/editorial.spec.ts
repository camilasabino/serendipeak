import { expect, test } from '@playwright/test';
import {
	anchorsOf,
	countOf,
	emptyElementsOf,
	textsOf
} from '../../src/mountain-page/test-support/markup';
import { bodyOf, fixture, headingsOf, resetStub } from './support';

interface Mountain {
	slug: string;
	name: string;
	sources?: object;
	primaryImage?: {
		author: string;
		sourcePageUrl?: string;
		license?: string;
		licenseUrl?: string;
	};
}

const complete = fixture<Mountain>('mountain-complete.json');
const sparse = fixture<Mountain>('mountain-sparse.json');
const minimal = fixture<Mountain>('mountain-minimal.json');
const daily = fixture<{ mountain: Mountain }>('daily-mountain.json');

const STAGE_LOADER = 'role="status"';

// The server renders these two empty by design: CSS draws the loader's bar, and the client mounts
// the 3D scene into the terrain host.
const EMPTY_BY_DESIGN = [
	expect.stringMatching(/^<span class="[\w-]+_bar" aria-hidden="true"><\/span>$/),
	expect.stringMatching(/^<div class="[\w-]+_terrain"><\/div>$/)
];

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

for (const mountain of [complete, sparse, minimal]) {
	test.describe(`permalink /mountains/${mountain.slug}`, () => {
		let html: string;

		test.beforeEach(async ({ request }) => {
			html = await (await request.get(`/mountains/${mountain.slug}`)).text();
		});

		test('has one h1 and the three landmarks in order', () => {
			expect(headingsOf(html)).toEqual([mountain.name]);
			expect([countOf(html, 'header'), countOf(html, 'main'), countOf(html, 'footer')]).toEqual([
				1, 1, 1
			]);
			expect(html.indexOf('<header')).toBeLessThan(html.indexOf('<main'));
			expect(html.indexOf('</main>')).toBeLessThan(html.indexOf('<footer'));
		});

		test('reads the editorial content before the stage', () => {
			const stage = html.indexOf(STAGE_LOADER);

			expect(stage).toBeGreaterThan(html.indexOf('<h1'));
			expect(stage).toBeGreaterThan(html.indexOf('Elevation'));
			expect(stage).toBeLessThan(html.indexOf('</main>'));
		});

		test('leaves no empty element or placeholder for absent fields', () => {
			const body = bodyOf(html);

			// Every check below passes on an empty string, so first prove the slice holds the page.
			expect(headingsOf(body)).toEqual([mountain.name]);
			expect(emptyElementsOf(body)).toEqual(EMPTY_BY_DESIGN);
			expect(body).not.toMatch(/undefined|null|NaN|\bN\/A\b/);
		});

		test('renders links only for the fields the mountain has', () => {
			const labels = anchorsOf(html).map(({ text }) => text);

			expect(labels.some((text) => text.includes('Wikipedia'))).toBe(false);
			expect(html).not.toContain('Data sources');
			expect(html.includes('<figure')).toBe(mountain.primaryImage !== undefined);
			expect(labels).not.toContain("Today's mountain");
			expect(labels.filter((text) => text === 'Today')).toHaveLength(1);
		});
	});
}

test.describe('photograph credit', () => {
	for (const mountain of [complete, sparse]) {
		test(`credits the author of ${mountain.slug} with the license after it`, async ({
			request
		}) => {
			const image = mountain.primaryImage!;
			const html = await (await request.get(`/mountains/${mountain.slug}`)).text();
			const anchors = anchorsOf(html);

			expect(textsOf(html, 'p')).toContain(`Photo by ${image.author}·${image.license}`);
			expect(anchors.find(({ text }) => text === image.author)?.href).toBe(image.sourcePageUrl);
			expect(anchors.find(({ text }) => text === image.license)?.href).toBe(image.licenseUrl);
			expect(html).not.toMatch(/Source:|View original|Wikimedia Commons/);
		});
	}
});

test.describe('minimal permalink', () => {
	test('collapses to elevation and coordinates', async ({ request }) => {
		const html = await (await request.get(`/mountains/${minimal.slug}`)).text();

		expect(textsOf(html, 'dt')).toEqual(['Continent', 'Coordinates']);
	});
});

test.describe('daily page', () => {
	test('composes the closing band and no link to itself', async ({ request }) => {
		const html = await (await request.get('/?utm=x')).text();
		expect(headingsOf(html)).toEqual([daily.mountain.name]);
		expect(html).not.toContain('>Today</p>');
		expect(html).not.toContain('<time');
		expect(html).toContain('A new mountain is chosen every day at 00:00 UTC.');
		expect(html.indexOf('Tomorrow, another mountain.')).toBeLessThan(html.indexOf(STAGE_LOADER));
		expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*href="\/"[^>]*>Today<\/a>/);
		expect(textsOf(html, 'button')).toEqual([
			'Search mountains',
			'Menu',
			'm',
			'ft',
			'Copy link',
			'View photo fullscreen',
			'Explore another',
			'3D',
			'Topo',
			'Mountain details',
			'Wide panel'
		]);
		expect(html).toMatch(/<button[^>]*disabled=""[^>]*>\s*<span[^>]*>View photo fullscreen/);
	});

	test('announces the daily reveal in the stage loader', async ({ request }) => {
		const html = await (await request.get('/')).text();

		expect(html).toContain('Revealing today&#x27;s mountain...');
	});
});
