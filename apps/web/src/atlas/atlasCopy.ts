import type { Continent, RegionArticle } from '../api/contract';
import type { Catalog } from '../i18n/catalog';
import { INTEGER_FORMAT } from '../i18n/format';
import { spanishLead, spanishPhrase, spanishProseName, type Place } from '../i18n/grammar';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { documentTitle, type ErrorContent } from '../mountain-page/pageCopy';
import { elevationUnit, type UnitSystem } from '../units/unitSystem';
import type { FilterKey } from './atlasFilter';
import { DEFAULT_ATLAS_SORT, type AtlasSort } from './atlasSort';
import { bandWholeBounds, type BandSelection } from './elevationBands';

export interface AtlasCopy {
	title: string;
	description: string;
	heading: string;
	/** The stage's loader while the atlas is prepared. */
	stageLabel: string;
	lede: (count: number) => string;
	/** Names the region that holds the navigation, filters and list; its headings say where the reader is. */
	sectionLabel: string;
	filteredHeading: string;
	allMountainsHeading: string;
	mountainCount: (count: number) => string;
	/** The noun alone, spoken after a figure that is set apart on screen. */
	mountainNoun: (count: number) => string;
	browseRanges: string;
	browseRangesIn: (continent: Continent) => string;
	continentMountains: (continent: Continent) => string;
	continentRanges: (continent: Continent) => string;
	allContinents: string;
	/** The way out of the flat list, which has no level above it but the continents themselves. */
	browseByContinent: string;
	browseByContinentClearing: (clearsFilters: boolean) => string;
	continentsRestored: (clearedFilters: boolean) => string;
	/** Spoken for the step of the trail that goes up one level, named by where it leads. */
	backTo: (destination: string) => string;
	/** As `backTo`, for a step named by a place rather than by a label. */
	backToPlace: (place: Place) => string;
	noContinentRanges: string;
	subranges: string;
	rangeMountains: string;
	/** Names the way up from the continent, range or list the reader is in. */
	trailLabel: string;
	backToAtlas: string;
	markerChooserTitle: string;
	closeMarkerChooser: string;
	loadFailed: ErrorContent;
	filter: string;
	filterToggle: (active: number) => string;
	activeFilters: string;
	removeFilter: (filter: string, value: string) => string;
	/** Said beside a filter none of whose choices would show fewer mountains than the list does now. */
	noOtherCountries: string;
	noRangesHere: string;
	noOtherElevationBands: string;
	sort: string;
	sortOptions: Readonly<Record<AtlasSort, string>>;
	reset: string;
	resetLabel: string;
	countryFilter: string;
	anyCountry: string;
	elevationFilter: string;
	anyElevation: string;
	rangeFilter: string;
	anyRange: string;
	elevationBandsGroup: string;
	elevationBandCount: (count: number) => string;
	selectedBandCount: (count: number) => string;
	clearElevation: string;
	clearElevationLabel: string;
	elevationClearedByUnits: string;
	searchCountries: string;
	searchRanges: string;
	/**
	 * Spoken after a range found by searching: the ranges above it, topmost first, the topmost led by
	 * its article. The sighted reader sees the same trail as labels.
	 */
	withinTrail: (trail: readonly string[], article?: RegionArticle) => string;
	noCountriesMatch: (query: string) => string;
	noRangesMatch: (query: string) => string;
	/** Said, unseen, as a search narrows the list. */
	choicesFound: (count: number) => string;
	filtersReset: (count: number, filters: string) => string;
	elevationBandsRemoved: (count: number, bands: string) => string;
	resultCount: (shown: number, total: number) => string;
	noMatchesTitle: string;
	noMatchesHint: string;
}

const TRAIL_SEPARATOR = ' › ';

const number = (locale: Locale, value: number) => INTEGER_FORMAT[locale].format(value);

// Continent names come from CLDR, which gives no article; the one that takes it in a sentence is here.
const SPANISH_CONTINENT_ARTICLES: Readonly<Partial<Record<string, RegionArticle>>> = { AN: 'la' };

const spanishContinent = ({ code, name }: Continent): Place => ({
	name,
	article: SPANISH_CONTINENT_ARTICLES[code]
});

export const ATLAS_COPY: Catalog<AtlasCopy> = {
	en: {
		title: documentTitle('Mountain Atlas — 3D Globe & Topo Map'),
		description:
			'Every mountain on SerendiPeak on a 3D globe or a topographic map: see where each one rises, how high it is, and open its page.',
		heading: 'Atlas',
		stageLabel: 'Preparing the atlas...',
		lede: (count) => {
			if (count === 0) {
				return 'There are no mountains on the atlas yet.';
			}

			return count === 1
				? 'The one mountain on SerendiPeak. Click or tap its point, or choose it below, to open its page.'
				: `Explore ${number('en', count)} mountains on the globe or the topo map: browse by continent, or filter and sort them.`;
		},
		sectionLabel: 'Atlas mountains',
		filteredHeading: 'Filtered mountains',
		allMountainsHeading: 'All mountains',
		mountainCount: (count) => (count === 1 ? '1 mountain' : `${number('en', count)} mountains`),
		mountainNoun: (count) => (count === 1 ? 'mountain' : 'mountains'),
		browseRanges: 'Browse mountain ranges',
		browseRangesIn: ({ name }) => `Browse mountain ranges in ${name}`,
		continentMountains: ({ name }) => `${name} mountains`,
		continentRanges: ({ name }) => `${name} mountain ranges`,
		allContinents: 'All continents',
		browseByContinent: 'Browse by continent',
		browseByContinentClearing: (clearsFilters) =>
			`Browse by continent, clearing ${clearsFilters ? 'filters and sort' : 'sort'}`,
		continentsRestored: (clearedFilters) =>
			clearedFilters ? 'Filters and sort cleared.' : 'Sort cleared.',
		backTo: (destination) => `Back to ${destination}`,
		backToPlace: ({ name }) => `Back to ${name}`,
		noContinentRanges: 'No mountain ranges here match the current filters.',
		subranges: 'Subranges',
		rangeMountains: 'Mountains',
		trailLabel: 'Atlas trail',
		backToAtlas: 'Back to atlas',
		markerChooserTitle: 'Which mountain?',
		closeMarkerChooser: 'Close the list of mountains',
		loadFailed: {
			title: "We couldn't load the atlas",
			message: "SerendiPeak couldn't load the atlas right now. Please try again.",
			retryable: true
		},
		filter: 'Filter',
		filterToggle: (active) => (active === 0 ? 'Filter' : `Filter, ${active} active`),
		activeFilters: 'Active filters',
		removeFilter: (filter, value) => `Remove ${filter}: ${value}`,
		noOtherCountries: 'No other countries here',
		noRangesHere: 'No ranges here',
		noOtherElevationBands: 'No other elevation bands here',
		sort: 'Sort',
		sortOptions: {
			name: 'Name A–Z',
			'elevation-desc': 'Highest first',
			'elevation-asc': 'Lowest first'
		},
		reset: 'Reset',
		resetLabel: 'Reset filters and sort',
		countryFilter: 'Country',
		anyCountry: 'All countries',
		elevationFilter: 'Elevation',
		anyElevation: 'Any elevation',
		rangeFilter: 'Mountain range',
		anyRange: 'All ranges',
		elevationBandsGroup: 'Elevation bands',
		elevationBandCount: (count) => `${count} elevation bands`,
		selectedBandCount: (count) => (count === 0 ? 'None selected' : `${count} selected`),
		clearElevation: 'Clear',
		clearElevationLabel: 'Clear elevation bands',
		elevationClearedByUnits: 'Elevation filter cleared after changing units.',
		searchCountries: 'Search countries',
		searchRanges: 'Search mountain ranges',
		withinTrail: (trail) => `, in ${trail.join(TRAIL_SEPARATOR)}`,
		noCountriesMatch: (query) => `No countries match “${query}”.`,
		noRangesMatch: (query) => `No mountain ranges match “${query}”.`,
		choicesFound: (count) => (count === 1 ? '1 result' : `${number('en', count)} results`),
		filtersReset: (_count, filters) => `${filters} reset: no mountains matched with your choice.`,
		elevationBandsRemoved: (count, bands) =>
			`Elevation ${count === 1 ? 'band' : 'bands'} ${bands} removed: no mountains matched with your choice.`,
		resultCount: (shown, total) => {
			if (total === 1) {
				return shown === 1 ? 'Showing the 1 mountain' : 'Showing 0 of 1 mountain';
			}

			return shown === total
				? `Showing all ${number('en', total)} mountains`
				: `Showing ${number('en', shown)} of ${number('en', total)} mountains`;
		},
		noMatchesTitle: 'No mountains match these filters.',
		noMatchesHint: 'Try a different combination, or reset to see them all.'
	},
	es: {
		title: documentTitle('Atlas de montañas — Globo 3D y mapa topográfico'),
		description:
			'Todas las montañas de SerendiPeak en un globo 3D o en un mapa topográfico: dónde se eleva cada una, qué altitud tiene y cómo abrir su página.',
		heading: 'Atlas',
		stageLabel: 'Preparando el atlas...',
		lede: (count) => {
			if (count === 0) {
				return 'Todavía no hay montañas en el atlas.';
			}

			return count === 1
				? 'La única montaña de SerendiPeak. Para abrir su página, haz clic o toca su punto, o elígela en la lista.'
				: `Explora ${number('es', count)} montañas en el globo o en el mapa topográfico: recórrelas por continente, o fíltralas y ordénalas.`;
		},
		sectionLabel: 'Montañas del atlas',
		filteredHeading: 'Montañas filtradas',
		allMountainsHeading: 'Todas las montañas',
		mountainCount: (count) => (count === 1 ? '1 montaña' : `${number('es', count)} montañas`),
		mountainNoun: (count) => (count === 1 ? 'montaña' : 'montañas'),
		browseRanges: 'Explorar cordilleras',
		browseRangesIn: (continent) =>
			`Explorar cordilleras ${spanishPhrase('de', spanishContinent(continent))}`,
		continentMountains: (continent) =>
			`Montañas ${spanishPhrase('de', spanishContinent(continent))}`,
		continentRanges: (continent) =>
			`Cordilleras ${spanishPhrase('de', spanishContinent(continent))}`,
		allContinents: 'Todos los continentes',
		browseByContinent: 'Explorar por continente',
		browseByContinentClearing: (clearsFilters) =>
			`Explorar por continente y ${clearsFilters ? 'quitar los filtros y el orden' : 'restablecer el orden'}`,
		continentsRestored: (clearedFilters) =>
			clearedFilters
				? 'Se quitaron los filtros y se restableció el orden.'
				: 'Se restableció el orden.',
		// A colon, because the destination may be a name that would need an article after "a".
		backTo: (destination) => `Volver a: ${destination}`,
		backToPlace: (place) =>
			place.article === undefined
				? `Volver a: ${place.name}`
				: `Volver ${spanishPhrase('a', place)}`,
		noContinentRanges: 'Aquí ninguna cordillera coincide con los filtros actuales.',
		subranges: 'Subcordilleras',
		rangeMountains: 'Montañas',
		trailLabel: 'Ruta de navegación del atlas',
		backToAtlas: 'Volver al atlas',
		markerChooserTitle: '¿Qué montaña?',
		closeMarkerChooser: 'Cerrar la lista de montañas',
		loadFailed: {
			title: 'No se pudo cargar el atlas',
			message: 'SerendiPeak no pudo cargar el atlas en este momento. Inténtalo de nuevo.',
			retryable: true
		},
		filter: 'Filtrar',
		filterToggle: (active) => {
			if (active === 0) {
				return 'Filtrar';
			}

			return `Filtrar, ${active} ${active === 1 ? 'activo' : 'activos'}`;
		},
		activeFilters: 'Filtros activos',
		removeFilter: (filter, value) => `Quitar filtro ${filter}: ${value}`,
		noOtherCountries: 'No hay otros países aquí',
		noRangesHere: 'No hay cordilleras aquí',
		noOtherElevationBands: 'No hay otros rangos aquí',
		sort: 'Ordenar',
		sortOptions: {
			name: 'Nombre A–Z',
			'elevation-desc': 'Mayor altitud',
			'elevation-asc': 'Menor altitud'
		},
		reset: 'Restablecer',
		resetLabel: 'Restablecer filtros y orden',
		countryFilter: 'País',
		anyCountry: 'Todos los países',
		elevationFilter: 'Altitud',
		anyElevation: 'Cualquier altitud',
		rangeFilter: 'Cordillera',
		anyRange: 'Todas las cordilleras',
		elevationBandsGroup: 'Rangos de altitud',
		elevationBandCount: (count) => `${count} rangos de altitud`,
		selectedBandCount: (count) => {
			if (count === 0) {
				return 'Ninguno seleccionado';
			}

			return `${count} ${count === 1 ? 'seleccionado' : 'seleccionados'}`;
		},
		clearElevation: 'Limpiar',
		clearElevationLabel: 'Limpiar rangos de altitud',
		elevationClearedByUnits: 'Se quitó el filtro de altitud al cambiar de unidades.',
		searchCountries: 'Buscar países',
		searchRanges: 'Buscar cordilleras',
		withinTrail: ([top = '', ...above], article) =>
			`, ${spanishLead('en', article)} ${[spanishProseName(top), ...above].join(TRAIL_SEPARATOR)}`,
		noCountriesMatch: (query) => `Ningún país coincide con “${query}”.`,
		noRangesMatch: (query) => `Ninguna cordillera coincide con “${query}”.`,
		choicesFound: (count) => (count === 1 ? '1 resultado' : `${number('es', count)} resultados`),
		filtersReset: (count, filters) =>
			`${count === 1 ? 'Se restableció' : 'Se restablecieron'} ${filters}: ninguna montaña coincidía con la selección.`,
		elevationBandsRemoved: (count, bands) =>
			`${count === 1 ? 'Se quitó el rango' : 'Se quitaron los rangos'} de altitud ${bands}: ninguna montaña coincidía con la selección.`,
		resultCount: (shown, total) => {
			if (total === 1) {
				return shown === 1 ? 'Se muestra la única montaña' : 'Se muestran 0 de 1 montaña';
			}
			if (shown === total) {
				return `Se muestran las ${number('es', total)} montañas`;
			}

			const verb = shown === 1 ? 'Se muestra' : 'Se muestran';
			return `${verb} ${number('es', shown)} de ${number('es', total)} montañas`;
		},
		noMatchesTitle: 'Ninguna montaña coincide con estos filtros.',
		noMatchesHint: 'Prueba otra combinación o restablece los filtros para verlas todas.'
	}
};

/**
 * The flat list of every match, which a filter or a non-default sort turns the continents into:
 * it says whether the list is narrowed and, when the order is not the default one, which order.
 */
export function flatHeading(
	filtered: boolean,
	sort: AtlasSort,
	locale: Locale = DEFAULT_LOCALE
): string {
	const copy = ATLAS_COPY[locale];
	const base = filtered ? copy.filteredHeading : copy.allMountainsHeading;

	return sort === DEFAULT_ATLAS_SORT ? base : `${base} · ${copy.sortOptions[sort]}`;
}

/**
 * A band as whole numbers with both ends included, though it holds every value up to the next. A
 * band of the other system is written in the displayed one with its own bounds, not rounded to a
 * band of that unit.
 */
export function elevationBandLabel(
	floor: number,
	system: UnitSystem,
	locale: Locale = DEFAULT_LOCALE,
	displayed: UnitSystem = system
): string {
	const { low, top } = bandWholeBounds(floor, system, displayed);

	return `${number(locale, low)}–${number(locale, top)} ${elevationUnit(displayed)}`;
}

/** What the closed Elevation control shows: nothing chosen, the one band, or how many. */
export function elevationSummary(
	selection: BandSelection | null,
	locale: Locale = DEFAULT_LOCALE,
	displayed?: UnitSystem
): string {
	if (selection === null) {
		return ATLAS_COPY[locale].anyElevation;
	}

	const { system, floors } = selection;

	return floors.length === 1
		? elevationBandLabel(floors[0]!, system, locale, displayed)
		: ATLAS_COPY[locale].elevationBandCount(floors.length);
}

// English keeps its list without a comma before "and", which `Intl.ListFormat('en')` would add.
const FILTER_LIST: Catalog<(items: string[]) => string> = {
	en: (items) =>
		items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : items.join(''),
	es: (items) => new Intl.ListFormat('es', { type: 'conjunction' }).format(items)
};

/** Said after a choice that left another selection with no mountains. */
export function autoResetNotice(
	reset: readonly FilterKey[],
	removedBands: BandSelection | null = null,
	locale: Locale = DEFAULT_LOCALE,
	displayed?: UnitSystem
): string {
	const copy = ATLAS_COPY[locale];
	const named: Record<FilterKey, string> = {
		country: `${copy.countryFilter} (${copy.anyCountry})`,
		elevationBands: `${copy.elevationFilter} (${copy.anyElevation})`,
		range: `${copy.rangeFilter} (${copy.anyRange})`
	};
	const sentences: string[] = [];

	if (reset.length > 0) {
		const list = FILTER_LIST[locale](reset.map((key) => named[key]));
		sentences.push(copy.filtersReset(reset.length, list));
	}
	if (removedBands !== null) {
		const bands = removedBands.floors.map((floor) =>
			elevationBandLabel(floor, removedBands.system, locale, displayed)
		);
		sentences.push(copy.elevationBandsRemoved(bands.length, bands.join(', ')));
	}

	return sentences.join(' ');
}

/**
 * What the atlas has to announce, kept as what happened and not as a sentence, so that it is
 * worded in the language on screen even after the reader changes it.
 */
export type AtlasNotice =
	| { kind: 'auto-reset'; reset: readonly FilterKey[]; removedBands: BandSelection | null }
	| { kind: 'continents-restored'; clearedFilters: boolean }
	| { kind: 'elevation-cleared-by-units' };

/** Empty when there is nothing to say. */
export function noticeText(
	notice: AtlasNotice | null,
	locale: Locale = DEFAULT_LOCALE,
	displayed?: UnitSystem
): string {
	switch (notice?.kind) {
		case undefined:
			return '';
		case 'auto-reset':
			return autoResetNotice(notice.reset, notice.removedBands, locale, displayed);
		case 'continents-restored':
			return ATLAS_COPY[locale].continentsRestored(notice.clearedFilters);
		case 'elevation-cleared-by-units':
			return ATLAS_COPY[locale].elevationClearedByUnits;
	}
}
