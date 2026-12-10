import type { PastDiscoveriesPage } from '../api/contract';
import type { DiscoveryArchiveApi } from '../api/MountainApi';
import type { Locale } from '../i18n/locales';
import { classifyFailure, NO_STORE, type FailureStatus } from '../mountain-page/pageModel';
import type { ArchiveCursor } from './archiveQuery';

/** What the archive page renders: a page of discoveries, or the archive being unavailable. */
export type ArchiveView =
	| { kind: 'page'; page: PastDiscoveriesPage; before: string | null }
	| { kind: 'unavailable'; before: string | null };

export type ArchiveLoad =
	| { kind: 'not-found' }
	| { kind: 'view'; view: ArchiveView; status: 200 | FailureStatus; cacheControl: string };

// A page changes when a day ends or a mountain's listing changes; a few minutes of sharing bounds
// both. The browser itself always asks again, so back and forward never show a stale page.
export const ARCHIVE_CACHE_CONTROL = 'public, max-age=0, s-maxage=300';

export async function loadDiscoveriesPage(
	api: DiscoveryArchiveApi,
	cursor: ArchiveCursor,
	locale?: Locale
): Promise<ArchiveLoad> {
	if (cursor.kind === 'invalid') {
		return { kind: 'not-found' };
	}

	const before = cursor.kind === 'before' ? cursor.date : null;
	const result = await api.getPastDiscoveries(before ?? undefined, locale);

	switch (result.kind) {
		case 'found':
			return {
				kind: 'view',
				view: { kind: 'page', page: result.page, before },
				status: 200,
				cacheControl: ARCHIVE_CACHE_CONTROL
			};
		case 'invalid-cursor':
			return { kind: 'not-found' };
		case 'unreachable':
		case 'api-error':
			return {
				kind: 'view',
				view: { kind: 'unavailable', before },
				status: classifyFailure(result.kind),
				cacheControl: NO_STORE
			};
	}
}
