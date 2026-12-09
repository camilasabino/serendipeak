import { useLocale } from './LocaleContext';
import type { Locale } from './locales';

/**
 * One namespace of interface text in every language. Typing a catalog as `Catalog<Shape>` makes a
 * missing language, or a missing or extra entry in any of them, a type error.
 */
export type Catalog<T> = Readonly<Record<Locale, T>>;

export function useCopy<T>(catalog: Catalog<T>): T {
	return catalog[useLocale()];
}
