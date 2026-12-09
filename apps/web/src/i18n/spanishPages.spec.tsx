import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AboutPage } from '../about/AboutPage';
import { ABOUT_COPY, BEHIND_AUTHOR, BEHIND_AUTHOR_URL } from '../about/aboutCopy';
import { groupByMonth, placeOfArchived } from '../discoveries/archiveMonths';
import { DiscoveriesPage } from '../discoveries/DiscoveriesPage';
import { ACONCAGUA, archivePage, discovery, EVEREST } from '../discoveries/test-support';
import { formatElevation } from '../formatElevation';
import { anchorsOf, textsOf } from '../mountain-page/test-support/markup';
import { SearchButton } from '../search/SearchControl';
import { SEARCH_COPY } from '../search/searchCopy';
import { SiteFooter } from '../shell/SiteFooter';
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
	});

	it('writes the About page and still links the author from the story', () => {
		const copy = ABOUT_COPY.es;
		const html = inSpanish(<AboutPage canonicalUrl={null} />);

		expect(textsOf(html, 'h1')).toEqual(['Un mundo de montañas por explorar.']);
		expect(textsOf(html, 'title')).toEqual([copy.title]);
		expect(copy.description.length).toBeLessThanOrEqual(160);
		expect(anchorsOf(html)).toContainEqual(
			expect.objectContaining({ href: BEHIND_AUTHOR_URL, text: BEHIND_AUTHOR })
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
			/>
		);

		expect(textsOf(html, 'title')).toEqual(['Descubrimientos anteriores · SerendiPeak']);
		expect(textsOf(html, 'h2')).toEqual(['diciembre de 2026']);
	});
});
