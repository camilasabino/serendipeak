import { browserPreferenceStorage, type PreferenceStorage } from '../preferenceStorage';
import type { Locale } from './locales';

export const LOCALE_PREFERENCE_STORAGE_KEY = 'serendipeak:locale';

/**
 * Records a language the visitor chose. The address alone decides a page's language: the record
 * never redirects and never changes what a URL serves; it is only there for what may later offer
 * the visitor their language.
 */
export function rememberLocale(
	locale: Locale,
	storage: PreferenceStorage | undefined = browserPreferenceStorage()
): void {
	try {
		storage?.setItem(LOCALE_PREFERENCE_STORAGE_KEY, locale);
	} catch {
		// Private windows and blocked site data throw; the choice then simply is not remembered.
	}
}
