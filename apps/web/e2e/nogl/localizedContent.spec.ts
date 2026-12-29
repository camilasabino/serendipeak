import { expect, test, type Page } from '@playwright/test';
import { resetStub, stubRequests, useScenario } from '../ssr/support';

// The `localized` scenario: the Matterhorn is translated in full as Cervino, Everest in part,
// Vinson not at all, and Aconcagua has a summary only.
const ALL_UNTRANSLATED = 'Esta información aún no está disponible en español.';
const PARTLY_UNTRANSLATED = 'Parte de esta información aún no está disponible en español.';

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

	return { documents, pageErrors };
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const text = (page: Page, content: string) => page.getByText(content, { exact: true });
const languageLink = (page: Page, name: 'English' | 'Español') =>
	page.getByRole('banner').getByRole('link', { name, exact: true });

const list = (page: Page, name = 'Montañas del atlas') => page.getByRole('region', { name });
const listHeading = (page: Page, name: string) =>
	list(page).getByRole('heading', { level: 2, name, exact: true });
const continent = (page: Page, name: string) =>
	list(page)
		.locator('ul > li > button')
		.filter({ hasText: new RegExp(`^${name}`) });
const rangeButton = (page: Page, name: string) =>
	list(page).getByRole('button', { name: new RegExp(`^${name}(\\d|\\s|$)`) });

async function openSpanishAtlas(page: Page) {
	await page.goto('/es/atlas');
	await page.waitForFunction(() => '__NEXT_DATA__' in window && 'next' in window);
	await expect(list(page).getByRole('button', { name: 'Filtrar' })).toBeVisible();
}

test.beforeEach(async ({ request }) => {
	await resetStub(request);
	await useScenario(request, 'localized');
});

test.describe('@nogl Spanish catalog content', () => {
	test('shows a published translation under its Spanish name, without a notice', async ({
		page
	}) => {
		const watched = await watch(page);

		await page.goto('/es/mountains/matterhorn');

		await expect(heading(page)).toHaveText('Cervino');
		for (const content of [
			'Un resumen de prueba en español sobre el Cervino.',
			'Una descripción de prueba en español sobre el Cervino.'
		]) {
			await expect(text(page, content)).toBeVisible();
			await expect(text(page, content)).not.toHaveAttribute('lang');
		}
		await expect(text(page, ALL_UNTRANSLATED)).toHaveCount(0);
		await expect(text(page, PARTLY_UNTRANSLATED)).toHaveCount(0);
		await expect(text(page, 'Italia y Suiza').first()).toBeVisible();
		await expect(text(page, 'Europa').first()).toBeVisible();
		await expect(page.getByRole('definition').filter({ hasText: 'Alpes Peninos' })).toBeVisible();
		expect(watched.pageErrors).toEqual([]);
	});

	test('says the whole text is still in English, and marks it as English', async ({ page }) => {
		await watch(page);

		await page.goto('/es/mountains/mount-vinson');

		await expect(text(page, ALL_UNTRANSLATED)).toBeVisible();
		await expect(text(page, 'A test summary in English about Vinson.')).toHaveAttribute(
			'lang',
			'en'
		);
		await expect(text(page, 'A test description in English about Vinson.')).toHaveAttribute(
			'lang',
			'en'
		);
		await expect(heading(page)).toHaveText('Mount Vinson');
		await expect(heading(page)).not.toHaveAttribute('lang');
	});

	test('says part of the text is in English, and marks that part alone', async ({ page }) => {
		await watch(page);

		await page.goto('/es/mountains/mount-everest');

		await expect(heading(page)).toHaveText('Monte Everest');
		await expect(text(page, PARTLY_UNTRANSLATED)).toBeVisible();
		await expect(text(page, ALL_UNTRANSLATED)).toHaveCount(0);
		await expect(
			text(page, 'Un resumen de prueba en español sobre el Everest.')
		).not.toHaveAttribute('lang');
		await expect(text(page, 'A test description in English about Everest.')).toHaveAttribute(
			'lang',
			'en'
		);
	});

	test('keeps the notice clear of the sharing buttons on the page of the day', async ({
		page,
		request
	}) => {
		await useScenario(request, 'ok');
		await watch(page);
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.goto('/es');

		const notice = page.getByText(/aún no está disponible en español\.$/);
		await expect(notice).toBeVisible();
		const words = await notice.evaluate((element) => {
			const range = document.createRange();
			range.selectNodeContents(element);
			return range.getBoundingClientRect().toJSON() as DOMRect;
		});
		const share = await page
			.getByRole('button', { name: /enlace/i })
			.first()
			.boundingBox();

		expect(words.right).toBeLessThan(share!.x);
	});

	test('does not count a text the mountain never had as untranslated', async ({ page }) => {
		await watch(page);

		await page.goto('/es/mountains/aconcagua');

		await expect(text(page, 'Un resumen de prueba en español sobre el Aconcagua.')).toBeVisible();
		await expect(text(page, ALL_UNTRANSLATED)).toHaveCount(0);
		await expect(text(page, PARTLY_UNTRANSLATED)).toHaveCount(0);
		await expect(text(page, 'América del Sur').first()).toBeVisible();
	});

	test('names the mountain of the day and the past ones in Spanish', async ({ page }) => {
		await watch(page);

		await page.goto('/es');
		await expect(heading(page)).toHaveText('Cervino');

		await page.goto('/es/discoveries');
		const main = page.getByRole('main');
		await expect(main.getByRole('link', { name: /Monte Everest/ })).toBeVisible();
		await expect(main.getByRole('link', { name: /Cervino/ })).toBeVisible();
		await expect(main).toContainText('Antártida');
	});

	for (const query of ['cervino', 'matterhorn']) {
		test(`finds the Cervino once when searching for “${query}”`, async ({ page, request }) => {
			await watch(page);
			await page.goto('/es/about');
			await page
				.getByRole('banner')
				.getByRole('button', { name: 'Buscar montañas', exact: true })
				.click();
			const dialog = page.getByRole('dialog', { name: 'Buscar montañas' });

			await dialog.getByRole('combobox', { name: 'Nombre de la montaña' }).fill(query);

			const options = dialog.getByRole('option');
			await expect(options).toHaveCount(1);
			await expect(options).toContainText('Cervino');
			expect(await stubRequests(request)).toContain('/api/v1/mountains?locale=es');
		});
	}
});

test.describe('@nogl Spanish geography in the atlas', () => {
	test('writes continents with the article each one takes', async ({ page }) => {
		await watch(page);
		await openSpanishAtlas(page);

		await continent(page, 'Antártida').click();
		await expect(listHeading(page, 'Montañas de la Antártida')).toBeFocused();

		await list(page).getByRole('button', { name: 'Todos los continentes' }).click();
		await continent(page, 'América del Sur').click();
		await expect(listHeading(page, 'Montañas de América del Sur')).toBeFocused();
		await expect(
			list(page).getByRole('button', { name: 'Explorar cordilleras de América del Sur' })
		).toBeVisible();
	});

	for (const { continentName, range, subrange, back } of [
		{
			continentName: 'América del Sur',
			range: 'Andes',
			subrange: 'Cordillera Principal',
			back: 'Volver a los Andes'
		},
		{
			continentName: 'Asia',
			range: 'Himalaya',
			subrange: 'Mahalangur',
			back: 'Volver al Himalaya'
		}
	]) {
		test(`leads back from ${subrange} with “${back}”`, async ({ page }) => {
			await watch(page);
			await openSpanishAtlas(page);
			await continent(page, continentName).click();
			await list(page)
				.getByRole('button', { name: `Explorar cordilleras de ${continentName}` })
				.click();
			await rangeButton(page, range).click();

			await rangeButton(page, subrange).click();
			await expect(listHeading(page, subrange)).toBeFocused();
			await list(page).getByRole('button', { name: back, exact: true }).click();

			await expect(listHeading(page, range)).toBeFocused();
		});
	}

	test('says in which range a filter choice sits, with its article', async ({ page }) => {
		await watch(page);
		await openSpanishAtlas(page);
		await list(page).getByRole('button', { name: 'Filtrar' }).click();

		await list(page)
			.getByRole('button', { name: /^Cordillera Todas las cordilleras/ })
			.click();
		await page.keyboard.type('principal');

		await expect(
			page.locator('[popover]').getByRole('option', { name: /^Cordillera Principal, en los Andes/ })
		).toBeVisible();
	});
});

test.describe('@nogl switching language over translated content', () => {
	test('keeps the selected mountain and shows it in each language', async ({ page }) => {
		const watched = await watch(page);
		await page.goto('/es/mountains/matterhorn');
		await expect(heading(page)).toHaveText('Cervino');

		await languageLink(page, 'English').click();

		await expect(page).toHaveURL(/\/mountains\/matterhorn$/);
		await expect(page).not.toHaveURL(/\/es\//);
		await expect(heading(page)).toHaveText('Matterhorn');
		await expect(text(page, 'A test summary in English about the Matterhorn.')).toBeVisible();
		await expect(text(page, ALL_UNTRANSLATED)).toHaveCount(0);

		await page.goBack();

		await expect(page).toHaveURL(/\/es\/mountains\/matterhorn$/);
		await expect(heading(page)).toHaveText('Cervino');
		await expect(text(page, 'Un resumen de prueba en español sobre el Cervino.')).toBeVisible();
		expect(watched.documents).toHaveLength(1);
		expect(watched.pageErrors).toEqual([]);
	});

	test('keeps the range being browsed in the atlas, renamed', async ({ page }) => {
		const watched = await watch(page);
		await openSpanishAtlas(page);
		await continent(page, 'América del Sur').click();
		await list(page)
			.getByRole('button', { name: 'Explorar cordilleras de América del Sur' })
			.click();
		await rangeButton(page, 'Andes').click();
		await rangeButton(page, 'Cordillera Principal').click();
		await expect(listHeading(page, 'Cordillera Principal')).toBeVisible();

		await languageLink(page, 'English').click();

		const english = list(page, 'Atlas mountains');
		await expect(page).toHaveURL(/\/atlas$/);
		await expect(
			english.getByRole('heading', { level: 2, name: 'Principal Cordillera' })
		).toBeVisible();
		await expect(english.getByRole('link', { name: /^Aconcagua/ })).toBeVisible();

		await page.goBack();

		await expect(listHeading(page, 'Cordillera Principal')).toBeVisible();
		await expect(list(page).getByRole('button', { name: 'Volver a los Andes' })).toBeVisible();
		expect(watched.documents).toHaveLength(1);
		expect(watched.pageErrors).toEqual([]);
	});
});
