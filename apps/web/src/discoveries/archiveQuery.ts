import type { ParsedUrlQuery } from 'node:querystring';
import { isCalendarDate } from '../api/schema';
import { DISCOVERIES_PATH } from './discoveriesCopy';

/** Which page of the archive a request asks for. */
export type ArchiveCursor =
	{ kind: 'newest' } | { kind: 'before'; date: string } | { kind: 'invalid' };

// A cursor is only ever a date the archive itself linked to; anything else, a repeated parameter
// included, names no page.
export function readCursor(query: ParsedUrlQuery): ArchiveCursor {
	const before = query.before;
	if (before === undefined) {
		return { kind: 'newest' };
	}

	return typeof before === 'string' && isCalendarDate(before)
		? { kind: 'before', date: before }
		: { kind: 'invalid' };
}

export function archiveHref(before?: string): string {
	return before === undefined
		? DISCOVERIES_PATH
		: `${DISCOVERIES_PATH}?before=${encodeURIComponent(before)}`;
}
