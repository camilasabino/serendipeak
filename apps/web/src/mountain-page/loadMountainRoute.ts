import type { MountainApi, MountainPreviewApi } from '../api/MountainApi';
import { parsePreviewGrant, type PreviewGrant } from '../editorial/preview/previewGrant';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { loadMountainPage } from './loadMountainPage';
import { previewLoad, type PageLoad, type PermanentRedirect } from './pageModel';
import type { MountainPageModel } from './applyPageLoad';

/**
 * The private page a preview grant opens, or nothing. A grant counts only for the page it was made
 * for: the same mountain in the same language. The token goes to the door of its own kind (the
 * English draft or the translation draft) and that door judges it from its signed claims, so a
 * token made for one never reads the other. Anything else, an expired or refused token or a draft
 * that is gone included, opens nothing, and nothing private is shown in its place.
 */
export async function loadPrivatePreview(
	api: MountainPreviewApi,
	slug: string,
	locale: Locale,
	grant: PreviewGrant | undefined
): Promise<PageLoad<MountainPageModel> | undefined> {
	if (grant?.slug !== slug || grant.locale !== locale) {
		return undefined;
	}

	const translated = locale !== DEFAULT_LOCALE;
	const result = translated
		? await api.getTranslationPreview(grant.token)
		: await api.getMountainPreview(grant.token);
	if (result.kind !== 'found' || result.mountain.slug !== slug) {
		return undefined;
	}

	// The document says what it is. A translation preview must be one for this very language, and
	// the English draft must not be a translation: either way a mismatch is refused, not rendered.
	if (result.mountain.translationPreview?.locale !== (translated ? locale : undefined)) {
		return undefined;
	}

	return previewLoad(result.mountain);
}

export interface MountainRouteRequest {
	slug: string;
	locale: Locale;
	/** Whether Next's Preview Mode is on for the request, which it decides by checking its cookies. */
	preview: boolean;
	/** What the Preview Mode cookie holds; only meaningful when `preview` is on. */
	previewData: unknown;
	/** Whether the language's public pages exist: never while the language is off. */
	languageServed: boolean;
}

/**
 * The page of a mountain for a request, or nothing when there is none for it.
 *
 * A private preview is tried first, and only a grant that opens it counts. Anything else is the
 * public page, which exists only while its language is served: a language that is off has no
 * public pages, so a request that merely looks like a preview, or carries a stale or refused grant,
 * gets nothing instead of the public page. A stale cookie never shows another mountain and never
 * changes what a visitor would see.
 */
export async function loadMountainRoute(
	api: MountainApi & MountainPreviewApi,
	{ slug, locale, preview, previewData, languageServed }: MountainRouteRequest
): Promise<PageLoad<MountainPageModel> | PermanentRedirect | undefined> {
	const privatePage = preview
		? await loadPrivatePreview(api, slug, locale, parsePreviewGrant(previewData))
		: undefined;
	if (privatePage) {
		return privatePage;
	}

	return languageServed ? loadMountainPage(api, slug, locale) : undefined;
}
