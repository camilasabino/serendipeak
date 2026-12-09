import type { MountainIndexEntry } from '../api/contract';
import { formatElevation } from '../formatElevation';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { type UnitSystem } from '../units/unitSystem';
import { formatCountries, formatRegion } from '../mountain-page/format';

// Where a mountain is, as concisely as the data allows: its countries, else its region, else its
// continent, which every mountain has.
export function placeOf(
	{ countries, region, continent }: MountainIndexEntry,
	locale: Locale = DEFAULT_LOCALE
): string {
	if (countries.length > 0) {
		return formatCountries(
			countries.map((country) => country.name),
			locale
		);
	}

	return region === null ? continent.name : formatRegion(region);
}

export function describeEntry(
	entry: MountainIndexEntry,
	system: UnitSystem = 'metric',
	locale: Locale = DEFAULT_LOCALE
): string {
	return `${placeOf(entry, locale)} · ${formatElevation(entry.elevationMeters, system, locale)}`;
}
