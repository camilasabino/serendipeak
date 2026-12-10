import type { Catalog } from '../i18n/catalog';
import type { Locale } from '../i18n/locales';
import { UNIT_SYSTEMS, type UnitSystem } from './unitSystem';

// The systems each language offers; the first stands in where the visitor's preference is not one
// of them. A catalog, so a language added later has to say which it offers.
const OFFERED: Catalog<readonly [UnitSystem, ...UnitSystem[]]> = {
	en: UNIT_SYSTEMS,
	es: ['metric']
};

export function unitSystemsFor(locale: Locale): readonly UnitSystem[] {
	return OFFERED[locale];
}

/**
 * The system a page in `locale` displays. The preference itself is left as it is, so a visitor who
 * returns to a language that offers it finds it again.
 */
export function effectiveUnitSystem(preferred: UnitSystem, locale: Locale): UnitSystem {
	const offered = OFFERED[locale];

	return offered.includes(preferred) ? preferred : offered[0];
}
