import type { Catalog } from './catalog';
import type { Locale } from './locales';

export interface NumberFormatter {
	format: (value: number) => string;
}

// Spanish sets thousands apart with a narrow space that never breaks the line, four-digit figures
// included, and writes decimals with a comma. CLDR's own `es` groups with a period and only from
// five digits, so the separator is replaced part by part.
const SPANISH_GROUP_SEPARATOR = '\u202F';

// The tags are always explicit, so the server and the browser cannot format a page differently.
const FORMATTERS: Catalog<(options: Intl.NumberFormatOptions) => NumberFormatter> = {
	en: (options) => new Intl.NumberFormat('en-US', options),
	es: (options) => {
		const format = new Intl.NumberFormat('es', { ...options, useGrouping: 'always' });

		return {
			format: (value) =>
				format
					.formatToParts(value)
					.map((part) => (part.type === 'group' ? SPANISH_GROUP_SEPARATOR : part.value))
					.join('')
		};
	}
};

export function numberFormat(locale: Locale, options: Intl.NumberFormatOptions): NumberFormatter {
	return FORMATTERS[locale](options);
}

// Base sensitivity ignores case and files "Écrins" beside "Ecrins", the order a reader scanning
// for a name expects. Spanish still counts "ñ" as a letter of its own, after "n".
export const NAME_COLLATOR: Catalog<Intl.Collator> = {
	en: new Intl.Collator('en', { sensitivity: 'base' }),
	es: new Intl.Collator('es', { sensitivity: 'base' })
};

export const INTEGER_FORMAT: Catalog<NumberFormatter> = {
	en: numberFormat('en', { maximumFractionDigits: 0 }),
	es: numberFormat('es', { maximumFractionDigits: 0 })
};
