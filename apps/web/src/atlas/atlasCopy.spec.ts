import { describe, expect, it } from 'vitest';
import {
	ATLAS_COPY,
	autoResetNotice,
	elevationBandLabel,
	elevationSummary,
	noticeText
} from './atlasCopy';
import { bandSelection } from './elevationBands';

const m = (...floors: number[]) => bandSelection('metric', floors);
const ft = (...floors: number[]) => bandSelection('imperial', floors);

describe('autoResetNotice', () => {
	it('names the one filter that went back to all', () => {
		expect(autoResetNotice(['elevationBands'])).toBe(
			'Elevation (Any elevation) reset: no mountains matched with your choice.'
		);
	});

	it('names several in order, joined in words', () => {
		expect(autoResetNotice(['country', 'range'])).toBe(
			'Country (All countries) and Mountain range (All ranges) reset: no mountains matched with your choice.'
		);
		expect(autoResetNotice(['country', 'elevationBands', 'range'])).toContain(
			'Country (All countries), Elevation (Any elevation) and Mountain range'
		);
	});
});

describe('removed bands notice', () => {
	it('names the bands that were let go while elevation stayed', () => {
		expect(autoResetNotice([], m(4000))).toBe(
			'Elevation band 4,000–4,999 m removed: no mountains matched with your choice.'
		);
		expect(autoResetNotice([], m(3000, 4000))).toBe(
			'Elevation bands 3,000–3,999 m, 4,000–4,999 m removed: no mountains matched with your choice.'
		);
	});

	it('names bands in the unit they were chosen in', () => {
		expect(autoResetNotice([], ft(29_000))).toBe(
			'Elevation band 29,000–29,999 ft removed: no mountains matched with your choice.'
		);
	});
});

describe('elevation band labels', () => {
	it('shows whole numbers with both ends included, in the band’s own unit', () => {
		expect(elevationBandLabel(4000, 'metric')).toBe('4,000–4,999 m');
		expect(elevationBandLabel(0, 'imperial')).toBe('0–999 ft');
		expect(elevationBandLabel(14_000, 'imperial')).toBe('14,000–14,999 ft');
	});
});

describe('unit change notice', () => {
	it('says the elevation filter was cleared', () => {
		expect(noticeText({ kind: 'elevation-cleared-by-units' })).toBe(
			'Elevation filter cleared after changing units.'
		);
	});
});

describe('elevationSummary', () => {
	it('says any, the one band, or how many', () => {
		expect(elevationSummary(null)).toBe('Any elevation');
		expect(elevationSummary(m(4000))).toBe('4,000–4,999 m');
		expect(elevationSummary(m(3000, 5000))).toBe('2 elevation bands');
		expect(elevationSummary(ft(3000, 4000, 5000))).toBe('3 elevation bands');
	});
});

describe('search copy', () => {
	it('quotes what was searched for', () => {
		const { noCountriesMatch, noRangesMatch } = ATLAS_COPY.en;

		expect(noCountriesMatch('xyz')).toBe('No countries match \u201cxyz\u201d.');
		expect(noRangesMatch('xyz')).toBe('No mountain ranges match \u201cxyz\u201d.');
	});

	it('counts the results of a search', () => {
		expect(ATLAS_COPY.en.choicesFound(1)).toBe('1 result');
		expect(ATLAS_COPY.en.choicesFound(12)).toBe('12 results');
	});
});

describe('places in atlas sentences', () => {
	const europe = { code: 'EU', name: 'Europa' };
	const antarctica = { code: 'AN', name: 'Antártida' };
	const southAmerica = { code: 'SA', name: 'América del Sur' };

	it('gives a Spanish continent the article its name takes', () => {
		const copy = ATLAS_COPY.es;

		expect(copy.continentMountains(southAmerica)).toBe('Montañas de América del Sur');
		expect(copy.continentMountains(antarctica)).toBe('Montañas de la Antártida');
		expect(copy.continentRanges(europe)).toBe('Cordilleras de Europa');
		expect(copy.browseRangesIn(antarctica)).toBe('Explorar cordilleras de la Antártida');
	});

	it('leads back to a range by its article, or by a colon when its name has none', () => {
		const copy = ATLAS_COPY.es;

		expect(copy.backToPlace({ name: 'Himalaya', article: 'el' })).toBe('Volver al Himalaya');
		expect(copy.backToPlace({ name: 'Andes', article: 'los' })).toBe('Volver a los Andes');
		expect(copy.backToPlace({ name: 'Pennine Alps' })).toBe('Volver a: Pennine Alps');
	});

	it('writes a range inside a sentence as running text, not as a title', () => {
		const copy = ATLAS_COPY.es;

		expect(copy.backToPlace({ name: 'Cordillera Blanca', article: 'la' })).toBe(
			'Volver a la cordillera Blanca'
		);
		expect(copy.backToPlace({ name: 'Montes Escandinavos', article: 'los' })).toBe(
			'Volver a los montes Escandinavos'
		);
		expect(copy.backToPlace({ name: 'Alto Atlas', article: 'el' })).toBe('Volver al Alto Atlas');
		expect(copy.backToPlace({ name: 'Gran Cáucaso', article: 'el' })).toBe(
			'Volver al Gran Cáucaso'
		);
	});

	it('places a range found by searching within the range above it, as running text', () => {
		const copy = ATLAS_COPY.es;

		expect(copy.withinTrail(['Andes'], 'los')).toBe(', en los Andes');
		expect(copy.withinTrail(['Himalaya'], 'el')).toBe(', en el Himalaya');
		expect(copy.withinTrail(['Tengritau'])).toBe(', en Tengritau');
		expect(copy.withinTrail(['Montes Escandinavos'], 'los')).toBe(', en los montes Escandinavos');
		expect(copy.withinTrail(['Cáucaso', 'Gran Cáucaso'], 'el')).toBe(
			', en el Cáucaso › Gran Cáucaso'
		);
		expect(copy.withinTrail(['Cordillera Blanca', 'Cordillera Lateral'], 'la')).toBe(
			', en la cordillera Blanca › Cordillera Lateral'
		);
	});

	it('keeps the English sentences as they were, whatever article a place carries', () => {
		const copy = ATLAS_COPY.en;

		expect(copy.continentMountains({ code: 'AN', name: 'Antarctica' })).toBe(
			'Antarctica mountains'
		);
		expect(copy.continentRanges({ code: 'EU', name: 'Europe' })).toBe('Europe mountain ranges');
		expect(copy.browseRangesIn({ code: 'EU', name: 'Europe' })).toBe(
			'Browse mountain ranges in Europe'
		);
		expect(copy.backToPlace({ name: 'Andes', article: 'los' })).toBe('Back to Andes');
		expect(copy.withinTrail(['Andes', 'Cordillera Blanca'], 'los')).toBe(
			', in Andes › Cordillera Blanca'
		);
		expect(copy.backToPlace({ name: 'Cordillera Blanca', article: 'la' })).toBe(
			'Back to Cordillera Blanca'
		);
	});
});

describe('Spanish atlas counts and notices', () => {
	const { filterToggle, mountainCount, resultCount, selectedBandCount } = ATLAS_COPY.es;

	it('agrees in number, zero included', () => {
		expect([0, 1, 75].map(mountainCount)).toEqual(['0 montañas', '1 montaña', '75 montañas']);
		expect([1, 2].map(filterToggle)).toEqual(['Filtrar, 1 activo', 'Filtrar, 2 activos']);
		expect([0, 1, 2].map(selectedBandCount)).toEqual([
			'Ninguno seleccionado',
			'1 seleccionado',
			'2 seleccionados'
		]);
		expect(resultCount(75, 75)).toBe('Se muestran las 75 montañas');
		expect(resultCount(1, 75)).toBe('Se muestra 1 de 75 montañas');
		expect(resultCount(0, 75)).toBe('Se muestran 0 de 75 montañas');
		expect(resultCount(1, 1)).toBe('Se muestra la única montaña');
		expect(resultCount(1200, 1500)).toBe('Se muestran 1\u202F200 de 1\u202F500 montañas');
	});

	it('groups band figures from four digits, in either unit', () => {
		expect(elevationBandLabel(4000, 'metric', 'es')).toBe('4\u202F000–4\u202F999 m');
		expect(elevationBandLabel(14_000, 'imperial', 'es')).toBe('14\u202F000–14\u202F999 ft');
		expect(elevationSummary(m(3000, 5000), 'es')).toBe('2 rangos de altitud');
	});

	it('writes a band of the other system with its own bounds in the displayed unit', () => {
		// 14,000 ft is 4,267.2 m and 15,000 ft is 4,572 m, which belongs to the next band.
		expect(elevationBandLabel(14_000, 'imperial', 'es', 'metric')).toBe('4\u202F268–4\u202F571 m');
		expect(elevationSummary(ft(14_000), 'es', 'metric')).toBe('4\u202F268–4\u202F571 m');
		expect(elevationBandLabel(4000, 'metric', 'en', 'imperial')).toBe('13,124–16,404 ft');
		expect(autoResetNotice([], ft(14_000), 'es', 'metric')).toContain('4\u202F268–4\u202F571 m');
	});

	it('says what was reset, with the verb in its number', () => {
		expect(autoResetNotice(['range'], null, 'es')).toBe(
			'Se restableció Cordillera (Todas las cordilleras): ninguna montaña coincidía con la selección.'
		);
		expect(autoResetNotice(['country', 'elevationBands', 'range'], null, 'es')).toBe(
			'Se restablecieron País (Todos los países), Altitud (Cualquier altitud) y Cordillera (Todas las cordilleras): ninguna montaña coincidía con la selección.'
		);
		expect(autoResetNotice([], m(4000), 'es')).toBe(
			'Se quitó el rango de altitud 4\u202F000–4\u202F999 m: ninguna montaña coincidía con la selección.'
		);
	});

	it('words one announcement in whichever language is shown', () => {
		const notice = { kind: 'continents-restored', clearedFilters: true } as const;

		expect(noticeText(notice)).toBe('Filters and sort cleared.');
		expect(noticeText(notice, 'es')).toBe('Se quitaron los filtros y se restableció el orden.');
		expect(noticeText(null, 'es')).toBe('');
	});
});
