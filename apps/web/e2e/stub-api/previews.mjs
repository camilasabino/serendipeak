// How the stub answers the two private preview doors, by the bearer token alone, as the API does
// from a token's signed claims. The tokens are test data.
import { localizedMountain } from './localization.mjs';

export const ENGLISH_GRANT = 'stub-english-grant';
export const SPANISH_GRANT = 'stub-spanish-grant';
export const GONE_GRANT = 'stub-spanish-gone';

export const ENGLISH_PREVIEW_PATH = '/api/v1/previews/mountain';
export const TRANSLATION_PREVIEW_PATH = '/api/v1/previews/mountain-translation';
export const DRAFT_SLUG = 'draft-peak';

const UNAUTHORIZED = {
	error: { code: 'PREVIEW_NOT_AUTHORIZED', message: 'Preview is not authorized' }
};
const DRAFT_GONE = {
	error: { code: 'TRANSLATION_DRAFT_NOT_FOUND', message: 'Translation draft not found' }
};

// The saved draft of a published mountain: a name and a summary, no description yet.
export const SPANISH_DRAFT = {
	name: 'Aconcagua (borrador)',
	summary: 'Resumen guardado solo como borrador.'
};

/** The answer of a preview door as a { status, body } pair, or null for a path that is not one. */
export function previewAnswer(pathname, token, mountainsBySlug) {
	if (pathname === ENGLISH_PREVIEW_PATH) {
		if (token !== ENGLISH_GRANT) {
			return { status: 401, body: UNAUTHORIZED };
		}
		const draft = { ...mountainsBySlug.get('aconcagua'), slug: DRAFT_SLUG, name: 'Draft Peak' };
		return { status: 200, body: draft };
	}
	if (pathname === TRANSLATION_PREVIEW_PATH) {
		if (token === GONE_GRANT) {
			return { status: 404, body: DRAFT_GONE };
		}
		if (token !== SPANISH_GRANT) {
			return { status: 401, body: UNAUTHORIZED };
		}
		const aconcagua = mountainsBySlug.get('aconcagua');
		const body = localizedMountain(aconcagua, 'es', new Map([['aconcagua', SPANISH_DRAFT]]));
		const inEnglish = aconcagua.description === undefined ? [] : ['description'];
		return {
			status: 200,
			body: {
				...body,
				translationPreview: { locale: 'es', inEnglish, needingReview: [], withoutEnglish: [] }
			}
		};
	}
	return null;
}
