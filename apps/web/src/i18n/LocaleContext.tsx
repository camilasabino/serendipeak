import { createContext, useContext } from 'react';
import { DEFAULT_LOCALE, type Locale } from './locales';

// Provided by the app from the router's locale, which comes from the address: nothing else sets it,
// so it cannot disagree with the URL. Renders without a provider (isolated tests) are in English.
const LocaleContext = createContext<Locale>(DEFAULT_LOCALE);

export const LocaleProvider = LocaleContext.Provider;

export function useLocale(): Locale {
	return useContext(LocaleContext);
}
