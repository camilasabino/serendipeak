import { describe, expect, it } from 'vitest';
import { archiveHref, readCursor } from './archiveQuery';

describe('readCursor', () => {
	it('reads no cursor as the newest page', () => {
		expect(readCursor({})).toEqual({ kind: 'newest' });
		expect(readCursor({ utm_source: 'x' })).toEqual({ kind: 'newest' });
	});

	it('reads a calendar date as an exclusive cursor', () => {
		expect(readCursor({ before: '2026-11-20' })).toEqual({ kind: 'before', date: '2026-11-20' });
	});

	it.each([[''], ['yesterday'], ['2026-02-30'], ['20261120'], [['2026-11-20', '2026-11-01']]])(
		'refuses %j',
		(before) => {
			expect(readCursor({ before })).toEqual({ kind: 'invalid' });
		}
	);
});

describe('archiveHref', () => {
	it('links the newest page without a query and older pages by cursor', () => {
		expect(archiveHref()).toBe('/discoveries');
		expect(archiveHref('2026-11-20')).toBe('/discoveries?before=2026-11-20');
	});
});
