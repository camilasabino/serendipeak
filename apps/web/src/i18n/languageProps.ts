import { DEFAULT_LOCALE, isLocale, LOCALES, type Locale } from './locales';

/** What a page tells the shell about its language: what the selector offers, and indexability. */
export interface LanguageAvailability {
	/** Empty when the page offers no choice, which hides the selector. */
	choices: Locale[];
	indexable: boolean;
}

export interface LanguageProps {
	languages: LanguageAvailability;
}

/**
 * The availability a page offers in `locale`. A page that does not declare one (the static
 * not-found and error pages, or a not-found answer from `getServerSideProps`) offers nothing in
 * the default language. In any other language it offers the way back to the default one and is
 * not indexed: the proxy only lets such a page render while its language is served.
 */
export function pageLanguages(pageProps: object, locale: Locale): LanguageAvailability | undefined {
	const declared = languagesOf(pageProps);
	if (declared !== undefined || locale === DEFAULT_LOCALE) {
		return declared;
	}

	return {
		choices: LOCALES.filter((choice) => choice === DEFAULT_LOCALE || choice === locale),
		indexable: false
	};
}

function languagesOf(pageProps: object): LanguageAvailability | undefined {
	const languages = 'languages' in pageProps ? pageProps.languages : undefined;
	if (typeof languages !== 'object' || languages === null) {
		return undefined;
	}

	const { choices, indexable } = languages as Partial<LanguageAvailability>;
	if (!Array.isArray(choices) || !choices.every(isLocale) || typeof indexable !== 'boolean') {
		return undefined;
	}

	return { choices, indexable };
}
