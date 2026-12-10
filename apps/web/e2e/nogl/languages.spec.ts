import { expect, test, type Page } from '@playwright/test';
import { fixture, resetStub } from '../ssr/support';

interface Named {
	slug: string;
	name: string;
}

// The stub's random answer is the first of its mountains that is not excluded.
const ACONCAGUA = fixture<Named>('mountain-complete.json');
const BARE_PEAK = fixture<Named>('mountain-minimal.json');

const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
const FLAT_STYLE = { version: 8, name: 'e2e', sources: {}, layers: [] };

const VIEWPORTS = [
	['desktop', { width: 1280, height: 800 }],
	['mobile', { width: 390, height: 844 }]
] as const;

const banner = (page: Page) => page.getByRole('banner');
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const ATLAS_NAMES = {
	en: { topo: 'Topo map', map: 'Topographic atlas', list: 'Atlas mountains' },
	es: { topo: 'Mapa topográfico', map: 'Atlas topográfico', list: 'Montañas del atlas' }
};
type Language = keyof typeof ATLAS_NAMES;
const topoButton = (page: Page, language: Language) =>
	page.getByRole('button', { name: ATLAS_NAMES[language].topo, exact: true });
const atlasMap = (page: Page, language: Language) =>
	page.getByRole('region', { name: ATLAS_NAMES[language].map });
const atlasList = (page: Page, language: Language) =>
	page.getByRole('region', { name: ATLAS_NAMES[language].list });

// The map's own rendering is not under test here, so it passes whether or not WebGL is available.
async function watch(page: Page) {
	const documents: string[] = [];
	const pageErrors: string[] = [];

	page.on('pageerror', (error) => pageErrors.push(error.message));
	page.on('request', (request) => {
		if (request.resourceType() === 'document') documents.push(request.url());
	});
	await page.route(
		(url) => url.hostname !== '127.0.0.1' && url.hostname !== 'localhost',
		(route) => route.abort('blockedbyclient')
	);
	await page.route(STYLE_URL, (route) => route.fulfill({ json: FLAT_STYLE }));

	return { documents, pageErrors };
}

// The header lays its settings out in the row on a wide screen and behind its menu on a phone.
async function inHeader(page: Page, control: ReturnType<Page['getByRole']>) {
	if (!(await control.isVisible())) {
		await banner(page)
			.getByRole('button', { name: /^Men[uú]$/ })
			.click();
	}
	await control.click();
}

const languageLink = (page: Page, name: 'English' | 'Español') =>
	banner(page).getByRole('link', { name, exact: true });

// Hidden controls count too: a closed phone menu must not pass for a selector that is not there.
const unitSelector = (page: Page, name: 'Units' | 'Unidades') =>
	banner(page).getByRole('group', { name, includeHidden: true });

test.beforeEach(async ({ request }) => {
	await resetStub(request);
});

for (const [label, viewport] of VIEWPORTS) {
	test.describe(`@nogl language selector (${label})`, () => {
		test.use({ viewport });

		test('switches the atlas between languages in place, keeping its view, mode and units', async ({
			page
		}) => {
			const watched = await watch(page);
			const imperial = banner(page).getByRole('button', { name: 'Imperial, feet' });
			const imperialEvenIfHidden = unitSelector(page, 'Units').getByRole('button', {
				name: 'Imperial, feet',
				includeHidden: true
			});
			const olympus = (language: Language) =>
				atlasList(page, language).getByRole('link', { name: /Mount Olympus/ });
			// A hidden language is linked from its own pages only, so the visit has to begin in Spanish
			// for the history to hold a Spanish entry that an English page can return to.
			await page.goto('/es/atlas?ref=e2e');
			await inHeader(page, languageLink(page, 'English'));
			await expect(page).toHaveURL(/\/atlas\?ref=e2e$/);
			await expect(page.locator('html')).toHaveAttribute('lang', 'en');
			await inHeader(page, imperial);
			await topoButton(page, 'en').click();
			await expect(atlasMap(page, 'en')).toBeVisible();
			await atlasList(page, 'en')
				.getByRole('button', { name: /^Europe/ })
				.click();
			await expect(olympus('en')).toContainText('9,573 ft');
			const mapHandle = await atlasMap(page, 'en').elementHandle();

			await page.goBack();

			await expect(page).toHaveURL(/\/es\/atlas\?ref=e2e$/);
			await expect(page.locator('html')).toHaveAttribute('lang', 'es');
			await expect(atlasList(page, 'es').getByRole('heading', { level: 2 })).toHaveText(
				'Montañas de Europe'
			);
			await expect(topoButton(page, 'es')).toHaveAttribute('aria-pressed', 'true');
			await expect(olympus('es')).toContainText(/2\s918 m/);
			await expect(unitSelector(page, 'Unidades')).toHaveCount(0);
			expect(await mapHandle?.evaluate((map) => map.isConnected)).toBe(true);

			await inHeader(page, languageLink(page, 'English'));

			await expect(page).toHaveURL(/\/atlas\?ref=e2e$/);
			await expect(page).not.toHaveURL(/\/es\//);
			await expect(page.locator('html')).toHaveAttribute('lang', 'en');
			await expect(atlasList(page, 'en').getByRole('heading', { level: 2 })).toHaveText(
				'Europe mountains'
			);
			await expect(topoButton(page, 'en')).toHaveAttribute('aria-pressed', 'true');
			await expect(unitSelector(page, 'Units')).toHaveCount(1);
			await expect(imperialEvenIfHidden).toHaveAttribute('aria-pressed', 'true');
			await expect(olympus('en')).toContainText('9,573 ft');
			expect(await mapHandle?.evaluate((map) => map.isConnected)).toBe(true);
			expect(await page.evaluate(() => localStorage.getItem('serendipeak:locale'))).toBe('en');
			expect(watched.documents).toHaveLength(1);
			expect(watched.pageErrors).toEqual([]);
		});

		test('leads from a Spanish page that does not exist to the same address in English', async ({
			page
		}) => {
			await watch(page);
			await page.goto('/es/no-such-page?ref=e2e');

			await inHeader(page, languageLink(page, 'English'));

			await expect(page).toHaveURL(/\/no-such-page\?ref=e2e$/);
			await expect(page.locator('html')).toHaveAttribute('lang', 'en');
		});

		// Without a query the router counts as ready from the first render, unlike with one. The
		// address itself is asserted, because a click would follow the current one either way.
		test('writes the visited address into the selector of a missing page', async ({ page }) => {
			const watched = await watch(page);
			await page.goto('/es/no-such-page');
			const english = languageLink(page, 'English');
			if (!(await english.isVisible())) {
				await banner(page).getByRole('button', { name: 'Menú' }).click();
			}

			await expect(english).toHaveAttribute('href', '/no-such-page');
			await expect(languageLink(page, 'Español')).toHaveAttribute('href', '/es/no-such-page');
			expect(watched.pageErrors).toEqual([]);
		});

		test('keeps Explore in Spanish', async ({ page }) => {
			const watched = await watch(page);
			await page.goto(`/es/mountains/${ACONCAGUA.slug}`);
			await expect(heading(page)).toHaveText(ACONCAGUA.name);

			await page.getByRole('button', { name: /^Explorar otra montaña/ }).click();

			await expect(page).toHaveURL(new RegExp(`/es/mountains/${BARE_PEAK.slug}$`));
			await expect(heading(page)).toHaveText(BARE_PEAK.name);
			expect(watched.documents).toHaveLength(1);
			expect(watched.pageErrors).toEqual([]);
		});
	});
}
