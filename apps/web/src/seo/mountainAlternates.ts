import type { Mountain } from '../api/contract';
import type { MountainApi } from '../api/MountainApi';
import { isIndexable, type LocaleStages } from '../i18n/availability';
import { DEFAULT_LOCALE, LOCALES, type Locale } from '../i18n/locales';

/**
 * The languages, besides the default one, in which a mountain has a published translation and
 * whose pages are public. The page's own language is known from the document it just read; for
 * every other the mountain index, which names the language of each entry's text, is asked.
 *
 * Whatever goes wrong while asking leaves the language out: an alternate that cannot be confirmed
 * is not advertised, and a mountain page must never fail because of it.
 */
export async function translatedLocalesOf(
	api: Pick<MountainApi, 'getMountainIndex'>,
	mountain: Pick<Mountain, 'slug' | 'contentLocale'>,
	pageLocale: Locale,
	stages: LocaleStages
): Promise<Locale[]> {
	const candidates = LOCALES.filter(
		(locale) => locale !== DEFAULT_LOCALE && isIndexable(locale, stages)
	);
	const confirmed = await Promise.all(
		candidates.map(async (locale) =>
			locale === pageLocale
				? mountain.contentLocale === locale
				: await hasTranslation(api, mountain.slug, locale)
		)
	);

	return candidates.filter((_, position) => confirmed[position]);
}

async function hasTranslation(
	api: Pick<MountainApi, 'getMountainIndex'>,
	slug: string,
	locale: Locale
): Promise<boolean> {
	try {
		const result = await api.getMountainIndex({ locale });

		return (
			result.kind === 'found' &&
			result.mountains.some((entry) => entry.slug === slug && entry.contentLocale === locale)
		);
	} catch (error) {
		console.error('The translations of a mountain could not be confirmed', error);

		return false;
	}
}
