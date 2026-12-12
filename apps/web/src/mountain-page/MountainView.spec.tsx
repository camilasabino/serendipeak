import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Mountain } from '../api/contract';
import { AtlasReturn } from '../atlas/AtlasReturn';
import { AtlasReturnProvider } from '../atlas/AtlasReturnContext';
import { contractFixture } from '../api/test-support/contractFixtures';
import { TestExperience } from '../test/TestExperience';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { DETAILS_PANEL_ID } from './detailsCopy';
import { MountainView } from './MountainView';
import { anchorsOf, countOf, hasEmptyElement, textsOf } from './test-support/markup';

const complete = contractFixture('mountain-complete.json') as Mountain;
const sparse = contractFixture('mountain-sparse.json') as Mountain;
const minimal = contractFixture('mountain-minimal.json') as Mountain;

function render(
	mountain: Mountain,
	daily = false,
	preview = false,
	nearby?: readonly NearbyMountain[]
): string {
	return renderToStaticMarkup(
		<TestExperience>
			<MountainView mountain={mountain} daily={daily} preview={preview} nearby={nearby} />
		</TestExperience>
	);
}

describe('MountainView sheet', () => {
	it('carries the id the edge control names as the panel it owns', () => {
		expect(render(complete)).toContain(`id="${DETAILS_PANEL_ID}"`);
	});
});

describe.each([
	['complete', complete],
	['sparse', sparse],
	['minimal', minimal]
])('%s fixture', (_name, mountain) => {
	it.each([false, true])('renders exactly one h1 with the name (daily: %s)', (daily) => {
		const html = render(mountain, daily);

		expect(textsOf(html, 'h1')).toEqual([mountain.name]);
		expect(countOf(html, 'h[2-6]')).toBe(0);
	});

	it.each([false, true])(
		'names its section by the heading and lets focus land there (daily: %s)',
		(daily) => {
			const html = render(mountain, daily);

			expect(html).toMatch(/<section aria-labelledby="mountain-name"[ >]/);
			expect(html).toMatch(/<h1 id="mountain-name" tabindex="-1"/);
		}
	);

	it.each([false, true])('leaves no empty element or placeholder text (daily: %s)', (daily) => {
		const html = render(mountain, daily);

		expect(hasEmptyElement(html)).toBe(false);
		expect(html).not.toMatch(/undefined|null|NaN|\bN\/A\b|[—–]|\bUnknown\b/);
	});

	it('opens every external link in a new tab without leaking the opener', () => {
		const external = anchorsOf(render(mountain)).filter(({ href }) => href.startsWith('http'));

		expect(external.length).toBeGreaterThan(0);
		for (const { attributes } of external) {
			expect(attributes).toContain('target="_blank"');
			expect(attributes).toContain('rel="external noopener noreferrer"');
		}
	});
});

describe('complete fixture', () => {
	const html = render(complete);

	it('renders elevation, photograph, summary, region, country, continent and coordinates in order', () => {
		expect(textsOf(html, 'dt')).toEqual(['Region', 'Country', 'Continent', 'Coordinates']);
		expect(textsOf(html, 'dd')).toEqual([
			'Principal Cordillera',
			'Argentina',
			'South America',
			'32.6531° S, 70.0120° W'
		]);
		const order = [
			'Elevation',
			'<figure',
			complete.summary,
			'Region',
			'Coordinates',
			'Explore another'
		].map((fragment) => html.indexOf(fragment ?? ''));
		expect(order.every((position) => position > -1)).toBe(true);
		expect(order).toEqual([...order].sort((a, b) => a - b));
	});

	it('links coordinates to a map search', () => {
		const anchors = anchorsOf(html);

		expect(anchors.find(({ text }) => text.startsWith('32.6531'))?.href).toBe(
			'https://www.google.com/maps/search/?api=1&query=-32.6531487%2C-70.0119607'
		);
		expect(anchors.some(({ text }) => text.includes('Wikipedia'))).toBe(false);
	});

	it('renders no data sources disclosure and no OpenStreetMap or Wikidata link', () => {
		expect(html).not.toContain('Data sources');
		expect(
			anchorsOf(html).filter(({ href }) => /openstreetmap\.org|wikidata\.org/.test(href))
		).toEqual([]);
	});
});

describe('sparse fixture', () => {
	const html = render(sparse);

	it('keeps the region and the photograph', () => {
		expect(textsOf(html, 'dt')).toEqual(['Region', 'Country', 'Continent', 'Coordinates']);
		expect(html).toContain('<figure');
	});
});

describe('minimal fixture', () => {
	const html = render(minimal);

	it('collapses to the name and the facts that exist', () => {
		expect(textsOf(html, 'dt')).toEqual(['Continent', 'Coordinates']);
		expect(textsOf(html, 'dd')).toEqual(['Europe', '45.0000° N, 10.0000° E']);
		expect(textsOf(html, 'p')).toEqual(['Elevation 2,000 m', 'Europe']);
	});

	it.each(['Countr', 'Region', '<figure', 'About this photo'])('renders no %s', (fragment) => {
		expect(html).not.toContain(fragment);
	});
});

describe('permalink composition', () => {
	const html = render(complete);

	it('leaves Today to the global navigation and shows no daily copy', () => {
		expect(anchorsOf(html).filter(({ href }) => href === '/')).toEqual([]);
		expect(html).not.toContain("Today's discovery");
		expect(html).not.toContain('Tomorrow, another mountain.');
	});

	it('offers no link to past discoveries', () => {
		expect(anchorsOf(html).some(({ href }) => href === '/discoveries')).toBe(false);
	});
});

describe('daily composition', () => {
	const html = render(complete, true);

	it('shows the closing band after the content', () => {
		expect(textsOf(html, 'p')).toEqual(
			expect.arrayContaining([
				'Tomorrow, another mountain.',
				'A new mountain is chosen every day at 00:00 UTC.'
			])
		);
		expect(html.indexOf('Tomorrow, another mountain.')).toBeGreaterThan(
			html.indexOf('Explore another')
		);
	});

	it('shows no Today label before the name and no date', () => {
		expect(textsOf(html, 'p')).not.toContain('Today');
		expect(html).not.toContain('<time');
	});

	it('closes with one quiet link to past discoveries, after the closing note', () => {
		const archive = anchorsOf(html).filter(({ href }) => href === '/discoveries');

		expect(archive.map(({ text }) => text)).toEqual(['Past discoveries →']);
		expect(html.indexOf('href="/discoveries"')).toBeGreaterThan(
			html.indexOf('A new mountain is chosen every day at 00:00 UTC.')
		);
	});

	it('does not link back to itself', () => {
		expect(anchorsOf(html).some(({ href }) => href === '/')).toBe(false);
	});

	it('renders the minimal fixture without the cue becoming a placeholder row', () => {
		const minimalDaily = render(minimal, true);

		expect(textsOf(minimalDaily, 'dt')).toEqual(['Continent', 'Coordinates']);
		expect(minimalDaily).toContain('Tomorrow, another mountain.');
	});
});

describe('sheet', () => {
	it('renders the editorial sheet only, leaving the landmark and the stage to the layout', () => {
		const html = render(complete);

		expect(html).not.toMatch(/<main|<canvas|<script|<iframe|cesium|role="status"/i);
		expect(textsOf(html, 'button')).toEqual([
			'Copy link',
			'View photo fullscreen',
			'Explore another'
		]);
	});
});

describe('preview', () => {
	it('tells the editor the page is an unpublished draft', () => {
		const html = render(complete, false, true);

		expect(html).toContain('role="note"');
		expect(html).toContain('This mountain is not published');
	});

	it('tells the reviewer of a translation preview what the draft leaves undone, in English', () => {
		const reviewed: Mountain = {
			...complete,
			contentLocale: 'es',
			translationPreview: {
				locale: 'es',
				inEnglish: ['summary'],
				needingReview: ['description'],
				withoutEnglish: []
			}
		};

		const html = render(reviewed, false, true);

		expect(html).toContain('role="note" lang="en"');
		expect(html).toContain('saved Spanish translation draft');
		expect(html).toContain('Shown in English, the draft has no text for it: summary.');
		expect(html).toContain('so it needs review: description.');
		expect(html).not.toContain('This mountain is not published');
	});

	it('offers no share link on a preview, whose address is not for sharing', () => {
		expect(render(complete, false, true)).not.toContain('Copy link');
	});

	it('shows no notice on a public page', () => {
		expect(render(complete)).not.toContain('not published');
	});

	it('renders a draft without camera, photograph or sources like the minimal fixture', () => {
		const html = render(minimal, false, true);

		expect(textsOf(html, 'h1')).toEqual([minimal.name]);
		expect(html).toContain('This mountain is not published');
	});
});

describe('atlas link', () => {
	it.each([
		['a permalink', false, false],
		['the daily page', true, false],
		['a draft preview', false, true]
	])(
		'is not in the markup of %s, which cannot know where the reader came from',
		(_n, daily, preview) => {
			expect(render(complete, daily, preview)).not.toContain('Back to atlas');
		}
	);

	it('is not in the server markup even when the client already knows the atlas opened the page', () => {
		const atlasReturn = new AtlasReturn(() => 'key-1');
		Object.defineProperty(atlasReturn, 'entryBelowIsAtlas', { value: true });

		const html = renderToStaticMarkup(
			<TestExperience>
				<AtlasReturnProvider value={atlasReturn}>
					<MountainView mountain={complete} daily={false} />
				</AtlasReturnProvider>
			</TestExperience>
		);

		expect(html).not.toContain('Back to atlas');
		expect(html).not.toContain('href="/atlas"');
	});
});

describe('share control', () => {
	it.each([
		['a mountain page', false],
		['the daily page', true]
	])('is offered on %s', (_name, daily) => {
		expect(textsOf(render(complete, daily), 'button')).toContain('Copy link');
	});

	it('stays on a permalink that offers no way back to the atlas', () => {
		const html = render(complete);

		expect(html).not.toContain('Back to atlas');
		expect(textsOf(html, 'button')).toContain('Copy link');
	});

	it('is never offered on a draft preview', () => {
		expect(textsOf(render(complete, false, true), 'button')).not.toContain('Copy link');
	});
});

describe('description', () => {
	const described = {
		...complete,
		description: 'Paragraph one, about the geology.\n\nParagraph two, about the first ascent.'
	};

	it.each([
		['permalink', false, false],
		['daily', true, false],
		['draft preview', false, true]
	])(
		'is shown on the %s page without adding a heading or an empty element',
		(_n, daily, preview) => {
			const html = render(described, daily, preview);

			expect(textsOf(html, 'p')).toEqual(
				expect.arrayContaining([
					'Paragraph one, about the geology.',
					'Paragraph two, about the first ascent.'
				])
			);
			expect(textsOf(html, 'h1')).toEqual([complete.name]);
			expect(countOf(html, 'h[2-6]')).toBe(0);
			expect(hasEmptyElement(html)).toBe(false);
		}
	);

	it('keeps the photograph, the facts, the attribution and the action of the page', () => {
		const html = render(described);

		expect(html).toContain('<figure');
		expect(textsOf(html, 'dt')).toEqual(['Region', 'Country', 'Continent', 'Coordinates']);
		expect(html).toContain('About this photo');
		expect(html).toContain('Explore another');
		expect(html.indexOf('Paragraph one')).toBeLessThan(html.indexOf('Explore another'));
	});
});

describe('nearby mountains', () => {
	const nearby: NearbyMountain[] = [
		{
			slug: 'cerro-el-plata',
			name: 'Cerro El Plata',
			place: 'Argentina',
			elevationMeters: 5968,
			coordinates: { latitude: -33.015925, longitude: -69.454922 },
			distanceKm: 66
		}
	];

	it.each([
		['a permalink', false, false],
		["today's mountain", true, false],
		['a draft preview', false, true]
	])(
		'lists them in the server-rendered sheet of %s, after the Explore action',
		(_name, daily, preview) => {
			const html = render(complete, daily, preview, nearby);

			expect(textsOf(html, 'h2')).toEqual(['Nearby mountains']);
			expect(anchorsOf(html).map(({ href }) => href)).toContain('/mountains/cerro-el-plata');
			expect(html.indexOf('Nearby mountains')).toBeGreaterThan(html.indexOf('Explore another'));
		}
	);

	it('keeps the closing note of today after them', () => {
		const html = render(complete, true, false, nearby);

		expect(html.indexOf('Tomorrow, another mountain.')).toBeGreaterThan(
			html.indexOf('Nearby mountains')
		);
	});

	it.each([undefined, []])('leaves the page as it is without any (%j)', (none) => {
		const html = render(complete, false, false, none);

		expect(html).toBe(render(complete));
		expect(html).not.toContain('Nearby mountains');
		expect(countOf(html, 'h[2-6]')).toBe(0);
	});

	it('adds no button, so Explore stays the one action of the sheet', () => {
		expect(textsOf(render(complete, false, false, nearby), 'button')).toEqual(
			textsOf(render(complete), 'button')
		);
	});

	it('shows the neighbours of the mountain being viewed as the page changes', () => {
		const first = render(complete, false, false, nearby);
		const second = render(sparse, false, false, [
			{ ...nearby[0]!, slug: 'other-peak', name: 'Other Peak' }
		]);

		expect(first).toContain('Cerro El Plata');
		expect(first).not.toContain('Other Peak');
		expect(second).toContain('Other Peak');
		expect(second).not.toContain('Cerro El Plata');
	});
});
