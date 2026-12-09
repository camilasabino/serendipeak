import { INTEGER_FORMAT } from './i18n/format';
import { DEFAULT_LOCALE, type Locale } from './i18n/locales';
import {
	DEFAULT_UNIT_SYSTEM,
	elevationIn,
	elevationUnit,
	type UnitSystem
} from './units/unitSystem';

/** The grouped, whole-number figure in the system's unit; elevations are stored in meters. */
export function formatElevationValue(
	meters: number,
	system: UnitSystem = DEFAULT_UNIT_SYSTEM,
	locale: Locale = DEFAULT_LOCALE
): string {
	return INTEGER_FORMAT[locale].format(elevationIn(meters, system));
}

export function formatElevation(
	meters: number,
	system: UnitSystem = DEFAULT_UNIT_SYSTEM,
	locale: Locale = DEFAULT_LOCALE
): string {
	return `${formatElevationValue(meters, system, locale)} ${elevationUnit(system)}`;
}
