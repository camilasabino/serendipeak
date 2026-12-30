import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { DailyMountain, Mountain } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import { RELOADED_VIEW_SCRIPT } from '../topo/stageMode';
import { TestExperience } from '../test/TestExperience';
import { AppFrame } from './AppFrame';
import { anchorsOf, countOf, textsOf, type Anchor } from './test-support/markup';
import { pageModelOf, type PageModel } from './pageModel';

const mountain = contractFixture('mountain-complete.json') as Mountain;
const daily = contractFixture('daily-mountain.json') as DailyMountain;

// A mountain page contributes content only; the layout supplies its landmark.
function render(pageProps: object, pathname?: string): string {
	const isMountainPage = pageModelOf(pageProps)?.kind !== 'error' && 'model' in pageProps;
	const content = <h1>Page</h1>;

	return renderToStaticMarkup(
		<TestExperience>
			<AppFrame pageProps={pageProps} year={2031} pathname={pathname}>
				{isMountainPage ? content : <main>{content}</main>}
			</AppFrame>
		</TestExperience>
	);
}

// An icon-only link takes its name from aria-label; the brand images are decorative (alt="").
function accessibleNameOf({ attributes, text }: Anchor): string {
	return /aria-label="([^"]*)"/.exec(attributes)?.[1] ?? text;
}

// Search, the menu button the narrow header shows, and the two unit buttons.
const HEADER_BUTTONS = ['Search mountains', 'Menu', 'm', 'ft'];
// The stage's switch between the 3D terrain and the topographic map, and the edge controls that open
// and close the details sheet and widen it, on every mountain page.
const STAGE_VIEW_BUTTONS = ['3D', 'Topo', 'Mountain details', 'Wide panel'];

const permalink: PageModel = { kind: 'mountain', mountain };
const dailyModel: PageModel = { kind: 'daily', daily };

describe('AppFrame landmarks', () => {
	it.each([
		['a permalink', { model: permalink }],
		['the daily page', { model: dailyModel }],
		['an error page', { model: { kind: 'error', reason: 'not-found' } }],
		['a page without data', {}]
	])('wraps %s in one banner, one main and one contentinfo, in that order', (_name, props) => {
		const html = render(props);

		expect([countOf(html, 'header'), countOf(html, 'main'), countOf(html, 'footer')]).toEqual([
			1, 1, 1
		]);
		expect(html.indexOf('<header')).toBeLessThan(html.indexOf('<main'));
		expect(html.indexOf('<main')).toBeLessThan(html.indexOf('<footer'));
	});
});

describe('AppFrame stage', () => {
	it.each([
		['a permalink', { model: permalink }],
		['the daily page', { model: dailyModel }]
	])('puts the stage loader after the page content on %s', (_name, props) => {
		const html = render(props);

		expect(html.indexOf('<h1>Page</h1>')).toBeLessThan(html.indexOf('role="status"'));
		expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('</main>'));
	});

	it.each([
		['an error page', { model: { kind: 'error', reason: 'not-found' } }],
		['a page without data', {}]
	])('renders no stage on %s', (_name, props) => {
		expect(render(props)).not.toContain('role="status"');
	});
});

describe('AppFrame reload script', () => {
	it.each([
		['a permalink', { model: permalink }],
		['the daily page', { model: dailyModel }],
		['the atlas', { model: { kind: 'atlas', mountains: [] } }]
	])('goes once after the stage loader on %s', (_name, props) => {
		const html = render(props);

		expect(countOf(html, 'script')).toBe(1);
		expect(html.indexOf('role="status"')).toBeLessThan(html.indexOf('<script>'));
		expect(html).toContain(`<script>${RELOADED_VIEW_SCRIPT}</script>`);
	});

	it.each([
		['an error page', { model: { kind: 'error', reason: 'not-found' } }],
		['a page without data', {}]
	])('is left out of %s', (_name, props) => {
		expect(render(props)).not.toMatch(/<script|data-stage/);
	});
});

describe('AppFrame details toggle', () => {
	it.each([
		['a permalink', { model: permalink }],
		['the daily page', { model: dailyModel }]
	])('offers the sheet open on %s', (_name, props) => {
		const html = render(props);

		expect(html).toContain('aria-controls="stage-details"');
		expect(html).toContain('aria-expanded="true"');
		expect(html).not.toContain('data-details');
		expect(html).toMatch(/<button[^>]*aria-pressed="false"[^>]*>(?:(?!<\/button>)[^])*Wide panel/);
	});

	it('offers nothing to close on a page without a stage', () => {
		expect(render({ model: { kind: 'error', reason: 'not-found' } })).not.toContain(
			'stage-details'
		);
	});
});

describe('AppFrame header', () => {
	it('links the brand home on every page', () => {
		for (const props of [{}, { model: permalink }]) {
			const html = render(props);
			const [brand] = anchorsOf(html);

			expect(brand).toMatchObject({ href: '/', text: 'SerendiPeak' });
			expect(brand && accessibleNameOf(brand)).toBe('SerendiPeak home');
			expect(brand?.attributes).not.toContain('aria-hidden');
			for (const [img] of html.matchAll(/<img[^>]*>/g)) {
				expect(img).toContain('alt=""');
			}
		}
	});

	it('keeps Explore out of the header on a permalink, where the sheet owns it', () => {
		const html = render({ model: permalink });
		const header = html.match(/<header[\s\S]*<\/header>/)?.[0] ?? '';

		expect(textsOf(header, 'button')).toEqual(HEADER_BUTTONS);
		expect(textsOf(html, 'button')).toEqual([...HEADER_BUTTONS, ...STAGE_VIEW_BUTTONS]);
		expect(html).not.toContain('Explore');
	});

	it('offers Today once, in the header, on the daily page and on a permalink', () => {
		for (const props of [{ model: dailyModel }, { model: permalink }]) {
			const html = render(props);

			const anchors = anchorsOf(html);

			expect(anchors.filter(({ href }) => href === '/').map(accessibleNameOf)).toEqual([
				'SerendiPeak home',
				'Today'
			]);
			expect(anchors.map(accessibleNameOf)).not.toContain("Today's mountain");
		}
	});

	it('keeps Explore out of the header on the daily page', () => {
		const html = render({ model: dailyModel });

		expect(textsOf(html, 'button')).toEqual([...HEADER_BUTTONS, ...STAGE_VIEW_BUTTONS]);
		expect(html).not.toContain('Explore');
	});

	it.each([
		['an error page', { model: { kind: 'error', reason: 'unreachable' } }],
		['a page without data', {}]
	])('shows no mountain navigation on %s', (_name, props) => {
		const html = render(props);

		expect(textsOf(html, 'button')).toEqual(HEADER_BUTTONS);
		expect(html).toContain('<header');
		expect(html.match(/<header[\s\S]*<\/header>/)?.[0]).not.toContain('Explore');
	});
});

describe('AppFrame About link', () => {
	it.each([
		['the daily page', { model: dailyModel }],
		['a permalink', { model: permalink }],
		['an error page', { model: { kind: 'error', reason: 'not-found' } }],
		['a page without data', {}]
	])('offers About in the primary navigation on %s', (_name, props) => {
		const html = render(props);
		const nav = html.match(/<nav[\s\S]*?<\/nav>/)?.[0] ?? '';

		expect(countOf(html, 'nav')).toBe(1);
		expect(nav).toContain('aria-label="Primary"');
		expect(anchorsOf(nav).slice(0, 3)).toMatchObject([
			{ href: '/', text: 'Today' },
			{ href: '/atlas', text: 'Atlas' },
			{ href: '/about', text: 'About' }
		]);
		expect(html.indexOf('<header')).toBeLessThan(html.indexOf('<nav'));
		expect(html.indexOf('</nav>')).toBeLessThan(html.indexOf('</header>'));
	});

	it('keeps the primary navigation to search, the menu, the three destinations and the units on a permalink', () => {
		const nav = render({ model: permalink }).match(/<nav[\s\S]*?<\/nav>/)?.[0] ?? '';

		expect(anchorsOf(nav).map(({ text }) => text)).toEqual(['Today', 'Atlas', 'About']);
		expect(textsOf(nav, 'button')).toEqual(HEADER_BUTTONS);
	});

	it('sets the unit selector apart from the destinations, after them in the menu panel', () => {
		const html = render({ model: permalink });
		const units = html.indexOf('role="group" aria-label="Units"');

		expect(units).toBeGreaterThan(html.indexOf('>About</a>'));
		expect(units).toBeLessThan(html.indexOf('</nav>'));
	});

	it.each([
		['the daily page', { model: dailyModel }],
		['a permalink', { model: permalink }],
		['an error page', { model: { kind: 'error', reason: 'not-found' } }],
		['a page without data', {}]
	])('offers search first in the primary navigation, closed, on %s', (_name, props) => {
		const html = render(props);
		const nav = html.match(/<nav[\s\S]*?<\/nav>/)?.[0] ?? '';

		expect(nav.indexOf('Search mountains')).toBeLessThan(nav.indexOf('href="/about"'));
		expect(nav).toContain('aria-haspopup="dialog"');
		expect(html).not.toContain('<dialog');
	});

	it('marks Atlas as the current page only on the atlas route', () => {
		const onAtlas = anchorsOf(render({}, '/atlas')).find(({ href }) => href === '/atlas');
		const elsewhere = anchorsOf(render({}, '/')).find(({ href }) => href === '/atlas');

		expect(onAtlas?.attributes).toContain('aria-current="page"');
		expect(elsewhere?.attributes).not.toContain('aria-current');
	});

	it('marks Today as the current page only on the home route', () => {
		const today = (pathname: string) =>
			anchorsOf(render({ model: dailyModel }, pathname)).find(
				({ text, href }) => href === '/' && text === 'Today'
			);

		expect(today('/')?.attributes).toContain('aria-current="page"');
		for (const pathname of ['/atlas', '/about', '/mountains/[slug]']) {
			expect(today(pathname)?.attributes).not.toContain('aria-current');
		}
	});

	it('leaves every primary destination unmarked on a mountain permalink', () => {
		const nav = render({ model: permalink }, '/mountains/[slug]').match(/<nav[\s\S]*?<\/nav>/)?.[0];

		expect(nav).not.toContain('aria-current');
	});

	it('marks About as the current page only on the About route', () => {
		const onAbout = anchorsOf(render({}, '/about')).find(({ href }) => href === '/about');
		const elsewhere = anchorsOf(render({}, '/')).find(({ href }) => href === '/about');

		expect(onAbout?.attributes).toContain('aria-current="page"');
		expect(elsewhere?.attributes).not.toContain('aria-current');
	});
});

describe('AppFrame footer', () => {
	const html = render({});

	it('shows the tagline, the given year and the external credits', () => {
		expect(textsOf(html, 'footer')[0]).toContain('A world of mountains to explore.');
		expect(html).toContain('© 2031');
		const external = anchorsOf(html).filter(({ href }) => href.startsWith('https://'));
		expect(external.map(({ href }) => href)).toEqual([
			'https://camilasabino.dev/',
			'https://github.com/camilasabino/serendipeak'
		]);
		for (const { attributes } of external) {
			expect(attributes).toContain('rel="external noopener noreferrer"');
		}
	});

	it('names the icon-only GitHub link', () => {
		expect(html).toContain('aria-label="GitHub"');
	});
});

describe('AppFrame stage views', () => {
	it.each([
		['a permalink', { model: permalink }],
		['the daily page', { model: dailyModel }]
	])('offers the topographic map on %s', (_name, pageProps) => {
		expect(render(pageProps)).toContain('aria-label="Stage view"');
	});

	it('offers it on the atlas too, which opens on the globe', () => {
		const html = render({ model: { kind: 'atlas', mountains: [] } }, '/atlas');

		expect(html).toMatch(/aria-pressed="true"[^>]*aria-label="3D globe"/);
		expect(html).toMatch(/aria-pressed="false"[^>]*aria-label="Topo map"/);
		expect(html).not.toMatch(/maplibre|maptoolkit|Loading the topographic map/i);
	});
});
