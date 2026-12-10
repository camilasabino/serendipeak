import type { Continent, Coordinates, Country, Region } from '../api/contract';
import type { Catalog } from '../i18n/catalog';
import { HEMISPHERE_LETTERS } from '../i18n/hemispheres';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';

const COORDINATE_DECIMALS = 4;

const COUNTRY_LIST: Catalog<Intl.ListFormat> = {
	en: new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }),
	es: new Intl.ListFormat('es', { style: 'long', type: 'conjunction' })
};

function formatAxis(
	value: number,
	positiveLabel: string,
	negativeLabel: string,
	unlabeledMagnitudes: number[]
): string {
	const magnitude = Math.abs(value).toFixed(COORDINATE_DECIMALS);

	if (unlabeledMagnitudes.includes(Number(magnitude))) {
		return `${magnitude}°`;
	}

	return `${magnitude}° ${value < 0 ? negativeLabel : positiveLabel}`;
}

export function formatCoordinates(
	{ latitude, longitude }: Coordinates,
	locale: Locale = DEFAULT_LOCALE
): string {
	const { north, south, east, west } = HEMISPHERE_LETTERS[locale];
	const formattedLatitude = formatAxis(latitude, north, south, [0]);
	const formattedLongitude = formatAxis(longitude, east, west, [0, 180]);

	return `${formattedLatitude}, ${formattedLongitude}`;
}

export function formatCountries(countries: string[], locale: Locale = DEFAULT_LOCALE): string {
	return COUNTRY_LIST[locale].format(countries);
}

// The region and its nearest ancestor, for example "Cordillera Blanca, Andes". The contract keeps
// the whole path so that a later page can show every ancestor.
export function formatRegion({ name, ancestors }: Region): string {
	const parent = ancestors.at(-1);

	return parent === undefined ? name : `${name}, ${parent.name}`;
}

const REGION_PATH_SEPARATOR = ' › ';

/** The whole hierarchy, root first, ending with the region itself: "Andes › Southern Andes". */
export function formatRegionPath({ name, ancestors }: Region): string {
	const names = [...ancestors.map((ancestor) => ancestor.name), name];

	return names.filter((part, index) => part !== names[index - 1]).join(REGION_PATH_SEPARATOR);
}

/** The country names that say more than the continent does; Antarctica is both. */
export function distinctCountryNames(continent: Continent, countries: Country[]): string[] {
	return countries.map(({ name }) => name).filter((name) => name !== continent.name);
}

/**
 * The geographic line under the name, most specific first: the region, then the countries. A
 * country that only repeats the continent (Antarctica) says nothing more, so the continent
 * stands alone, and a mountain with no countries still gets a place.
 */
export function formatPlaceParts(
	continent: Continent,
	countries: Country[],
	region: Region | null | undefined,
	locale: Locale = DEFAULT_LOCALE
): string[] {
	const names = distinctCountryNames(continent, countries);
	const where = names.length > 0 ? formatCountries(names, locale) : continent.name;

	return region ? [region.name, where] : [where];
}

const PARAGRAPH_BREAK = /\r?\n[^\S\r\n]*\r?\n/;

/** The paragraphs of a plain text, which separates them by an empty line. */
export function splitParagraphs(text: string): string[] {
	return text
		.split(PARAGRAPH_BREAK)
		.map((paragraph) => paragraph.trim())
		.filter((paragraph) => paragraph !== '');
}
