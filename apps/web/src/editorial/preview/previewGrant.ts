import { isValidSlug } from '../../api/schema';
import { DEFAULT_LOCALE, isLocale, type Locale } from '../../i18n/locales';
import { localizedPath } from '../../i18n/paths';

/**
 * What a preview session remembers: one bearer token, the one mountain page it was made for and the
 * language of that page. A grant in the default language previews the English draft of an
 * unpublished mountain; in another language it previews that language's saved translation draft.
 * The locale here only chooses the address and the cookie path: the mountain API decides, from the
 * token's own signed claims, what the token may read.
 */
export interface PreviewGrant {
	token: string;
	slug: string;
	locale: Locale;
}

// The token only ever travels as a bearer credential and as a cookie value, so it is held to the
// alphabet Django's signer produces: anything else could not be ours and must not reach a header.
const TOKEN_PATTERN = /^[A-Za-z0-9_\-.:=]+$/;
export const MAX_TOKEN_LENGTH = 512;

// Mirrors the API's token lifetime for the cookie only; the API alone decides whether a token is
// still good.
export const PREVIEW_MAX_AGE_SECONDS = 900;

export function parsePreviewGrant(value: unknown): PreviewGrant | undefined {
	if (typeof value !== 'object' || value === null) {
		return undefined;
	}
	const { token, slug, locale = DEFAULT_LOCALE } = value as Record<string, unknown>;
	if (
		typeof token !== 'string' ||
		token.length === 0 ||
		token.length > MAX_TOKEN_LENGTH ||
		!TOKEN_PATTERN.test(token) ||
		!isValidSlug(slug) ||
		!isLocale(locale)
	) {
		return undefined;
	}

	return { token, slug, locale };
}

/** The address of the page a grant was made for. */
export function previewPagePath(grant: Pick<PreviewGrant, 'slug' | 'locale'>): string {
	return localizedPath(`/mountains/${grant.slug}`, grant.locale);
}

export function parsePreviewFragment(hash: string): PreviewGrant | undefined {
	const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);

	// A link that names no language is a grant for the default one, as every link was before there
	// were others; a language that is named must be one this site has.
	return parsePreviewGrant({
		token: params.get('token'),
		slug: params.get('slug'),
		locale: params.get('locale') ?? undefined
	});
}
