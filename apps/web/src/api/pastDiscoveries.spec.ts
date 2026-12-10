import { describe, expect, it } from 'vitest';
import type { PastDiscoveriesPage } from './contract';
import { HttpMountainApi } from './HttpMountainApi';
import { isPastDiscoveriesPage } from './schema';
import {
	BASE_URL,
	requestedInit,
	requestedUrl,
	serving,
	stubFetch
} from './test-support/stubFetch';

const EVEREST = {
	slug: 'mount-everest',
	name: 'Mount Everest',
	continent: { code: 'AS', name: 'Asia' },
	countries: [
		{ code: 'CN', name: 'China' },
		{ code: 'NP', name: 'Nepal' }
	]
};

const PAGE: PastDiscoveriesPage = {
	discoveries: [
		{ date: '2026-11-28', mountain: EVEREST },
		{ date: '2026-11-27', mountain: null },
		{ date: '2026-11-20', mountain: EVEREST }
	],
	nextBefore: '2026-11-20'
};

function api(fetch: ReturnType<typeof stubFetch>) {
	return new HttpMountainApi({ baseUrl: BASE_URL, fetch });
}

describe('isPastDiscoveriesPage', () => {
	it('accepts a page with listed and unlisted days, and the oldest page', () => {
		expect(isPastDiscoveriesPage(PAGE)).toBe(true);
		expect(isPastDiscoveriesPage({ ...PAGE, nextBefore: null })).toBe(true);
		expect(isPastDiscoveriesPage({ discoveries: [], nextBefore: null })).toBe(true);
	});

	it.each([
		['no list', { nextBefore: null }],
		['a missing cursor member', { discoveries: [] }],
		['a cursor on an empty page', { discoveries: [], nextBefore: '2026-11-01' }],
		['a cursor other than the oldest day', { ...PAGE, nextBefore: '2026-11-27' }],
		[
			'an impossible date',
			{ discoveries: [{ date: '2026-02-30', mountain: null }], nextBefore: null }
		],
		[
			'a timestamp for a date',
			{ discoveries: [{ date: '2026-11-28T00:00:00Z', mountain: null }], nextBefore: null }
		],
		['an absent mountain member', { discoveries: [{ date: '2026-11-28' }], nextBefore: null }],
		[
			'an unsafe slug',
			{
				discoveries: [{ date: '2026-11-28', mountain: { ...EVEREST, slug: '../today' } }],
				nextBefore: null
			}
		],
		[
			'an empty name',
			{
				discoveries: [{ date: '2026-11-28', mountain: { ...EVEREST, name: '' } }],
				nextBefore: null
			}
		],
		[
			'oldest first',
			{
				discoveries: [
					{ date: '2026-11-20', mountain: null },
					{ date: '2026-11-28', mountain: null }
				],
				nextBefore: null
			}
		],
		[
			'a repeated day',
			{
				discoveries: [
					{ date: '2026-11-28', mountain: null },
					{ date: '2026-11-28', mountain: EVEREST }
				],
				nextBefore: null
			}
		]
	])('rejects %s', (_, body) => {
		expect(isPastDiscoveriesPage(body)).toBe(false);
	});
});

describe('HttpMountainApi.getPastDiscoveries', () => {
	it('reads the newest page without a cursor, honouring HTTP caching', async () => {
		const fetch = serving(PAGE);

		expect(await api(fetch).getPastDiscoveries()).toEqual({ kind: 'found', page: PAGE });
		expect(requestedUrl(fetch)).toBe(`${BASE_URL}/api/v1/discoveries`);
		expect(requestedInit(fetch).cache).toBeUndefined();
	});

	it('passes the cursor as an encoded query parameter', async () => {
		const fetch = serving(PAGE);

		await api(fetch).getPastDiscoveries('2026-11-20');

		expect(requestedUrl(fetch)).toBe(`${BASE_URL}/api/v1/discoveries?before=2026-11-20`);
	});

	it('names a language other than the default after the cursor', async () => {
		const fetch = serving(PAGE);

		await api(fetch).getPastDiscoveries('2026-11-20', 'es');
		await api(fetch).getPastDiscoveries(undefined, 'es');

		expect(requestedUrl(fetch)).toBe(`${BASE_URL}/api/v1/discoveries?before=2026-11-20&locale=es`);
		expect(requestedUrl(fetch, 1)).toBe(`${BASE_URL}/api/v1/discoveries?locale=es`);
	});

	it('accepts an archived mountain read in a named language', () => {
		const discoveries = [{ date: '2026-11-28', mountain: { ...EVEREST, contentLocale: 'es' } }];

		expect(isPastDiscoveriesPage({ discoveries, nextBefore: null })).toBe(true);
	});

	it('reports a refused cursor apart from other failures', async () => {
		const fetch = serving({ error: { code: 'INVALID_CURSOR', message: 'bad' } }, 400);

		expect(await api(fetch).getPastDiscoveries('nope')).toEqual({ kind: 'invalid-cursor' });
	});

	it('treats a malformed page as an API error', async () => {
		const fetch = serving({ discoveries: 'none' });

		expect(await api(fetch).getPastDiscoveries()).toEqual({ kind: 'api-error', status: 200 });
	});

	it('reports a server error and an unreachable API', async () => {
		const failing = serving({ error: { code: 'INTERNAL_ERROR', message: 'x' } }, 500);
		const down = stubFetch(async () => {
			throw new TypeError('fetch failed');
		});

		expect(await api(failing).getPastDiscoveries()).toEqual({ kind: 'api-error', status: 500 });
		expect(await api(down).getPastDiscoveries()).toEqual({ kind: 'unreachable' });
	});
});
