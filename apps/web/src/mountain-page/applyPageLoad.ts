import type { ServerResponse } from 'node:http';
import { localizedPath } from '../i18n/paths';
import type { Locale } from '../i18n/locales';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { LanguageAlternate } from '../seo/languageLinks';
import type {
	ErrorModel,
	MountainModel,
	PageLoad,
	PageModel,
	PermanentRedirect
} from './pageModel';

export type MountainPageModel = MountainModel | ErrorModel;

export interface MountainPageProps {
	model: MountainPageModel;
	/** Absent when the site origin is not configured; no absolute URL is then published. */
	siteOrigin: string | null;
	/** Supplementary; absent where a page was rendered without any. */
	nearby?: NearbyMountain[];
	/** The page's equivalents in other languages; none unless they are indexed too. */
	alternates?: LanguageAlternate[];
}

export function applyPageLoad<M extends PageModel>(
	response: Pick<ServerResponse, 'statusCode' | 'setHeader'>,
	load: PageLoad<M>
): { props: { model: M } } {
	response.statusCode = load.status;
	if (load.cacheControl !== undefined) {
		response.setHeader('Cache-Control', load.cacheControl);
	}

	if (load.noindex) {
		response.setHeader('X-Robots-Tag', 'noindex');
	}

	return { props: { model: load.model } };
}

export function applyPermanentRedirect(
	response: Pick<ServerResponse, 'setHeader'>,
	redirect: PermanentRedirect,
	locale: Locale
): { redirect: { destination: string; statusCode: 308 } } {
	response.setHeader('Cache-Control', redirect.cacheControl);

	// Next prefixes a redirect with the language of neither the request nor the destination, so a
	// former address in one language would otherwise lead to the default one.
	return {
		redirect: { destination: localizedPath(redirect.destination, locale), statusCode: 308 }
	};
}
