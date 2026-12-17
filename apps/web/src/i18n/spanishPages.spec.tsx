import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AboutPage } from '../about/AboutPage';
import { ABOUT_COPY, BEHIND_AUTHOR } from '../about/aboutCopy';
import { indexEntry } from '../api/test-support/indexEntries';
import { AtlasPageView } from '../atlas/AtlasPageView';
import { AtlasPanel } from '../atlas/AtlasPanel';
import { AtlasViewProvider } from '../atlas/AtlasViewContext';
import { AtlasViewStore } from '../atlas/AtlasViewStore';
import { MarkerChooser } from '../atlas/MarkerChooser';
import { groupByMonth, placeOfArchived } from '../discoveries/archiveMonths';
import { DiscoveriesPage } from '../discoveries/DiscoveriesPage';
import { ACONCAGUA, archivePage, discovery, EVEREST } from '../discoveries/test-support';
import { formatElevation } from '../formatElevation';
import { anchorsOf, textsOf } from '../mountain-page/test-support/markup';
import { SearchButton } from '../search/SearchControl';
import { SEARCH_COPY } from '../search/searchCopy';
import { SiteFooter } from '../shell/SiteFooter';
import { TestExperience } from '../test/TestExperience';
import { TestRouter } from '../test/TestRouter';
import { LocaleProvider } from './LocaleContext';

vi.mock('next/head', () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>
}));

const inSpanish = (node: ReactNode) =>
	renderToStaticMarkup(<LocaleProvider value="es">{node}</LocaleProvider>);

describe('Spanish figures and dates', () => {
	it('groups thousands from four digits, in either unit system', () => {
		expect(formatElevation(8849, 'metric', 'es')).toBe('8\u202F849 m');
		expect(formatElevation(8849, 'imperial', 'es')).toBe('29\u202F032 ft');
	});

	it('writes the archive dates in UTC and joins countries with a conjunction', () => {
		const [month] = groupByMonth([discovery('2026-12-01', EVEREST)], 'es');

		expect(month?.label).toBe('diciembre de 2026');
		expect(month?.days[0]?.weekday).toBe('mar');
		expect(month?.days[0]?.fullDate).toBe('martes, 1 de diciembre de 2026');
		expect(placeOfArchived(EVEREST, 'es')).toContain(' y ');
	});
});

describe('Spanish search counts', () => {
	const { prompt, results } = SEARCH_COPY.es;

	it('agrees in number, and says when there is nothing', () => {
		expect(prompt(0)).toBe('Todavía no hay montañas para buscar.');
		expect(prompt(1)).toBe('Escribe para buscar en 1 montaña.');
		expect(prompt(75)).toBe('Escribe para buscar entre 75 montañas.');
		expect(results(0, ' x ')).toBe('Ninguna montaña coincide con “x”.');
		expect(results(1, 'x')).toBe('1 montaña encontrada.');
		expect(results(2, 'x')).toBe('2 montañas encontradas.');
	});
});

describe('Spanish pages', () => {
	it('names the search button with its visible word first', () => {
		expect(textsOf(inSpanish(<SearchButton onOpen={() => {}} />), 'button')).toEqual([
			'Buscar montañas'
		]);
	});

	it('writes the footer', () => {
		const html = inSpanish(<SiteFooter year={2026} />);

		expect(html).toContain('Un mundo de montañas por explorar.');
		expect(html).toContain('Creado por');
		expect(anchorsOf(html)).toContainEqual(
			expect.objectContaining({ href: 'https://camilasabino.dev/es/', text: 'Camila Sabino' })
		);
	});

	it('writes the About page and still links the author from the story', () => {
		const copy = ABOUT_COPY.es;
		const html = inSpanish(<AboutPage siteOrigin={null} />);

		expect(textsOf(html, 'h1')).toEqual(['Un mundo de montañas por explorar.']);
		expect(textsOf(html, 'title')).toEqual([copy.title]);
		expect(copy.description.length).toBeLessThanOrEqual(160);
		expect(anchorsOf(html)).toContainEqual(
			expect.objectContaining({ href: 'https://camilasabino.dev/es/', text: BEHIND_AUTHOR })
		);
	});

	it('writes the archive', () => {
		const html = inSpanish(
			<DiscoveriesPage
				archive={{
					kind: 'page',
					page: archivePage([discovery('2026-12-01', ACONCAGUA)], null),
					before: null
				}}
				canonicalUrl={null}
				siteOrigin={null}
			/>
		);

		expect(textsOf(html, 'title')).toEqual(['Descubrimientos anteriores · SerendiPeak']);
		expect(textsOf(html, 'h2')).toEqual(['diciembre de 2026']);
	});
});

describe('the Spanish atlas', () => {
	const mountains = [
		indexEntry('aconcagua', 'Aconcagua', { elevationMeters: 6961 }),
		indexEntry('everest', 'Mount Everest', { elevationMeters: 8849 })
	];
	const panel = (store = new AtlasViewStore()) =>
		inSpanish(
			<TestRouter pathname="/atlas">
				<TestExperience>
					<AtlasViewProvider value={store}>
						<AtlasPanel mountains={mountains} />
					</AtlasViewProvider>
				</TestExperience>
			</TestRouter>
		);

	it('writes the continents, their counts and each mountain’s figures', () => {
		const html = panel();

		expect(html).toContain('Explora 2 montañas');
		expect(textsOf(html, 'h2')).toEqual(['Todos los continentes']);
		expect(html).toContain('aria-label="Montañas del atlas"');
		expect(html).toContain('2 montañas');
		expect(html).toContain('6\u202F961 m');
	});

	it('heads the flat list a sort leaves with the order, keeping the sort itself', () => {
		const store = new AtlasViewStore();
		store.setSort('elevation-desc');

		expect(textsOf(panel(store), 'h2')).toEqual(['Todas las montañas · Mayor altitud']);
		expect(store.getSnapshot().sort).toBe('elevation-desc');
	});

	it('writes the marker chooser, its figures included', () => {
		const html = inSpanish(
			<TestRouter pathname="/atlas">
				<MarkerChooser
					choice={{ kind: 'choice', mountains: [...mountains], at: { x: 0, y: 0 } }}
					onClose={() => {}}
				/>
			</TestRouter>
		);

		expect(html).toContain('¿Qué montaña?');
		expect(html).toContain('aria-label="Cerrar la lista de montañas"');
		expect(html).toContain('8\u202F849 m');
	});

	it('says in Spanish that the atlas could not be loaded', () => {
		const html = inSpanish(
			<TestRouter pathname="/atlas">
				<AtlasPageView model={{ kind: 'error', reason: 'unreachable' }} siteOrigin={null} />
			</TestRouter>
		);

		expect(textsOf(html, 'h1')).toEqual(['No se pudo cargar el atlas']);
		expect(textsOf(html, 'button')).toEqual(['Reintentar']);
	});
});
