import type { MountainApi } from '../api/MountainApi';
import { readSiteOrigin, type SiteEnv } from '../config/siteOrigin';
import { readLocaleStages } from '../i18n/availability';
import type { Locale } from '../i18n/locales';
import { mountainHref } from '../explore/navigate';
import type { MountainPageModel } from '../mountain-page/applyPageLoad';
import { TODAY_PATH } from '../mountain-page/pageCopy';
import { languageAlternates, type LanguageAlternate } from './languageLinks';
import { translatedLocalesOf } from './mountainAlternates';

type SeoEnv = SiteEnv & Readonly<Record<string, string | undefined>>;

/**
 * The equivalents of a mountain page, or of the daily page, in the other languages it is indexed
 * in. A private preview and a failed load are no pages to advertise, and a mountain is offered in a
 * language only while its translation is published there. Nothing is asked of the API while no
 * other language is public, so a site with its languages off or hidden behaves as before.
 */
export async function alternatesForPage(
	api: Pick<MountainApi, 'getMountainIndex'>,
	model: MountainPageModel,
	locale: Locale,
	env: SeoEnv
): Promise<LanguageAlternate[]> {
	const origin = readSiteOrigin(env) ?? null;
	const stages = readLocaleStages(env);

	switch (model.kind) {
		case 'daily':
			return languageAlternates({ origin, path: TODAY_PATH, locale, stages });
		case 'mountain': {
			if (model.preview || origin === null) {
				return [];
			}

			return languageAlternates({
				origin,
				path: mountainHref(model.mountain.slug),
				locale,
				stages,
				translatedIn: await translatedLocalesOf(api, model.mountain, locale, stages)
			});
		}
		case 'error':
			return [];
	}
}
