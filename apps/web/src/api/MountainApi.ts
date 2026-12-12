import type { Locale } from '../i18n/locales';
import type {
	DailyMountainResult,
	MountainIndexResult,
	MountainResult,
	PastDiscoveriesResult,
	RandomMountainResult
} from './contract';

/**
 * The mountain API. A `locale` asks for names and texts in that language where the catalog has them
 * published, English otherwise, and each document then says which (`contentLocale`). Without one,
 * or with the default language, the answer is the English one every earlier client received.
 */
export interface MountainApi {
	getMountain(slug: string, locale?: Locale): Promise<MountainResult>;
	// `fresh` skips every HTTP cache for a server-side consumer that must not publish a stale answer.
	getMountainIndex(options?: { fresh?: boolean; locale?: Locale }): Promise<MountainIndexResult>;
	getDailyMountain(locale?: Locale): Promise<DailyMountainResult>;
	getRandomMountain(exclude?: string, locale?: Locale): Promise<RandomMountainResult>;
}

// Kept apart from MountainApi: only the server reads a preview, so the browser-side API never
// carries the token.
export interface MountainPreviewApi {
	/** The English draft of an unpublished mountain; only a token made for that is accepted. */
	getMountainPreview(token: string): Promise<MountainResult>;
	/**
	 * The mountain with the saved translation draft laid over it. Which mountain and which language
	 * come from the token's own signed claims, and a token made for the English draft is refused.
	 */
	getTranslationPreview(token: string): Promise<MountainResult>;
}

// Read only by the server: every page of the archive is rendered there, so the browser never
// fetches it.
export interface DiscoveryArchiveApi {
	/** `before` is an exclusive cursor, a YYYY-MM-DD date; omitted, the newest page is read. */
	getPastDiscoveries(before?: string, locale?: Locale): Promise<PastDiscoveriesResult>;
}
