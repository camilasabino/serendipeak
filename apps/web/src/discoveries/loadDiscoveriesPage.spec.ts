import { describe, expect, it } from 'vitest';
import { FakeMountainApi } from '../api/test-support/FakeMountainApi';
import { ARCHIVE_CACHE_CONTROL, loadDiscoveriesPage } from './loadDiscoveriesPage';
import { archivePage, discovery } from './test-support';

const PAGE = archivePage([discovery('2026-11-28')]);

describe('loadDiscoveriesPage', () => {
	it('loads the newest page for public caching', async () => {
		const api = new FakeMountainApi({ pastDiscoveries: { kind: 'found', page: PAGE } });

		const load = await loadDiscoveriesPage(api, { kind: 'newest' });

		expect(load).toEqual({
			kind: 'view',
			view: { kind: 'page', page: PAGE, before: null },
			status: 200,
			cacheControl: ARCHIVE_CACHE_CONTROL
		});
		expect(api.getPastDiscoveriesCalls).toEqual([undefined]);
	});

	it('passes the cursor on and remembers it for the page', async () => {
		const api = new FakeMountainApi({ pastDiscoveries: { kind: 'found', page: PAGE } });

		const load = await loadDiscoveriesPage(api, { kind: 'before', date: '2026-11-20' });

		expect(api.getPastDiscoveriesCalls).toEqual(['2026-11-20']);
		expect(load).toMatchObject({ view: { before: '2026-11-20' } });
	});

	it('answers an unreadable cursor as not found without asking the API', async () => {
		const api = new FakeMountainApi();

		expect(await loadDiscoveriesPage(api, { kind: 'invalid' })).toEqual({ kind: 'not-found' });
		expect(api.getPastDiscoveriesCalls).toEqual([]);
	});

	it('answers a cursor the API refuses as not found', async () => {
		const api = new FakeMountainApi({ pastDiscoveries: { kind: 'invalid-cursor' } });

		expect(await loadDiscoveriesPage(api, { kind: 'before', date: '2026-11-20' })).toEqual({
			kind: 'not-found'
		});
	});

	it.each([
		[{ kind: 'unreachable' } as const, 503],
		[{ kind: 'api-error', status: 500 } as const, 502]
	])('renders an uncached unavailable archive when the API fails (%j)', async (result, status) => {
		const api = new FakeMountainApi({ pastDiscoveries: result });

		expect(await loadDiscoveriesPage(api, { kind: 'newest' })).toEqual({
			kind: 'view',
			view: { kind: 'unavailable', before: null },
			status,
			cacheControl: 'no-store'
		});
	});
});
