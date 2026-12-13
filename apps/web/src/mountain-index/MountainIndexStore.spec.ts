import { afterEach, describe, expect, it, vi } from 'vitest';
import type { MountainIndexResult } from '../api/contract';
import { MountainIndexStore, type MountainIndexState } from './MountainIndexStore';
import { indexEntry } from '../api/test-support/indexEntries';
import { findMountains, prepareIndex } from '../search/findMountains';

const FOUND: MountainIndexResult = {
	kind: 'found',
	mountains: [indexEntry('aconcagua', 'Aconcagua')]
};
const REFRESHED: MountainIndexResult = {
	kind: 'found',
	mountains: [indexEntry('aconcagua', 'Aconcagua'), indexEntry('mont-blanc', 'Mont Blanc')]
};

function deferred<T>() {
	let resolve!: (value: T) => void;
	const promise = new Promise<T>((done) => (resolve = done));
	return { promise, resolve };
}

function storeAnswering(...results: (MountainIndexResult | Promise<MountainIndexResult>)[]) {
	let clock = 0;
	const getMountainIndex = vi.fn(async () => {
		const next = results.shift();
		if (next === undefined) {
			throw new Error('unexpected request');
		}
		return next;
	});
	const store = new MountainIndexStore({
		api: { getMountainIndex },
		now: () => clock,
		maxAgeMs: 1_000,
		retryAfterMs: 500
	});
	const states: MountainIndexState['status'][] = [];
	store.subscribe(() => states.push(store.getSnapshot().status));

	return {
		store,
		getMountainIndex,
		states,
		advance: (ms: number) => {
			clock += ms;
		}
	};
}

// The browser's tab lifecycle, which the node test environment lacks.
function stubTab() {
	const page = Object.assign(new EventTarget(), { visibilityState: 'visible' });
	const window = new EventTarget();
	vi.stubGlobal('document', page);
	vi.stubGlobal('window', window);

	return {
		show: () => {
			page.visibilityState = 'visible';
			page.dispatchEvent(new Event('visibilitychange'));
		},
		hide: () => {
			page.visibilityState = 'hidden';
			page.dispatchEvent(new Event('visibilitychange'));
		},
		focus: () => window.dispatchEvent(new Event('focus'))
	};
}

afterEach(() => {
	vi.unstubAllGlobals();
});

function slugsOf(state: MountainIndexState): string[] {
	return state.status === 'ready' ? state.mountains.map((mountain) => mountain.slug) : [];
}

describe('MountainIndexStore', () => {
	it('requests nothing until search asks for the index', () => {
		const { store, getMountainIndex } = storeAnswering(FOUND);

		expect(store.getSnapshot()).toEqual({ status: 'idle' });
		expect(getMountainIndex).not.toHaveBeenCalled();
	});

	it('asks for the index in its own language', async () => {
		const getMountainIndex = vi.fn(async () => FOUND);
		const spanish = new MountainIndexStore({ api: { getMountainIndex }, locale: 'es' });
		const english = new MountainIndexStore({ api: { getMountainIndex } });

		await spanish.request();
		await english.request();

		expect(getMountainIndex.mock.calls).toEqual([[{ locale: 'es' }], [{ locale: undefined }]]);
	});

	it('loads the index once and becomes ready', async () => {
		const { store, getMountainIndex, states } = storeAnswering(FOUND);

		await store.request();

		expect(states).toEqual(['loading', 'ready']);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
		expect(getMountainIndex).toHaveBeenCalledTimes(1);
	});

	it('shares one request between overlapping asks', async () => {
		const answer = deferred<MountainIndexResult>();
		const { store, getMountainIndex } = storeAnswering(answer.promise);

		const first = store.request();
		const second = store.request();
		answer.resolve(FOUND);
		await Promise.all([first, second]);

		expect(getMountainIndex).toHaveBeenCalledTimes(1);
	});

	it('reuses a fresh index without requesting it again', async () => {
		const { store, getMountainIndex, advance } = storeAnswering(FOUND);
		await store.request();

		advance(999);
		await store.request();

		expect(getMountainIndex).toHaveBeenCalledTimes(1);
	});

	it('refreshes a stale index in the background, keeping it searchable meanwhile', async () => {
		const answer = deferred<MountainIndexResult>();
		const { store, states, advance } = storeAnswering(FOUND, answer.promise);
		await store.request();
		advance(1_000);

		const refresh = store.request();
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
		answer.resolve(REFRESHED);
		await refresh;

		expect(states).toEqual(['loading', 'ready', 'ready']);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua', 'mont-blanc']);
	});

	it('keeps the stale index when a refresh fails and tries again once the backoff passes', async () => {
		const { store, getMountainIndex, advance } = storeAnswering(
			FOUND,
			{ kind: 'unreachable' },
			REFRESHED
		);
		await store.request();
		advance(1_000);

		await store.request();
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);

		advance(500);
		await store.request();
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua', 'mont-blanc']);
		expect(getMountainIndex).toHaveBeenCalledTimes(3);
	});

	it('does not ask again during the backoff, and a failure does not renew the index age', async () => {
		const { store, getMountainIndex, advance } = storeAnswering(
			FOUND,
			{ kind: 'api-error', status: 503 },
			{ kind: 'api-error', status: 503 }
		);
		await store.request();
		advance(1_000);
		await store.request();

		advance(499);
		await store.request();
		await store.request();
		expect(getMountainIndex).toHaveBeenCalledTimes(2);

		advance(1);
		await store.request();
		expect(getMountainIndex).toHaveBeenCalledTimes(3);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
	});

	it('keeps asking for a missing index on every ask, since someone is waiting on it', async () => {
		const { store, getMountainIndex } = storeAnswering({ kind: 'unreachable' }, FOUND);

		await store.request();
		await store.request();

		expect(getMountainIndex).toHaveBeenCalledTimes(2);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
	});

	it.each([
		[{ kind: 'unreachable' } as const, 'unreachable'],
		[{ kind: 'api-error', status: 500 } as const, 'api-error']
	])('fails with the reason of a %j answer and recovers on retry', async (failure, reason) => {
		const { store } = storeAnswering(failure, FOUND);

		await store.request();
		expect(store.getSnapshot()).toEqual({ status: 'failed', reason });

		await store.request();
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
	});

	it('reports an unexpected error and fails as an API error', async () => {
		const onError = vi.fn();
		const error = new Error('NEXT_PUBLIC_API_BASE_URL is missing');
		const store = new MountainIndexStore({
			api: { getMountainIndex: async () => Promise.reject(error) },
			onError
		});

		await store.request();

		expect(store.getSnapshot()).toEqual({ status: 'failed', reason: 'api-error' });
		expect(onError).toHaveBeenCalledWith(error);
	});

	it('is ready with an empty index for an empty catalog', async () => {
		const { store } = storeAnswering({ kind: 'found', mountains: [] });

		await store.request();

		expect(store.getSnapshot()).toEqual({ status: 'ready', mountains: [] });
	});

	it('stops notifying a listener that unsubscribed', async () => {
		const store = new MountainIndexStore({ api: { getMountainIndex: async () => FOUND } });
		const listener = vi.fn();
		store.subscribe(listener)();

		await store.request();

		expect(listener).not.toHaveBeenCalled();
	});

	it('takes a seeded index as fresh, so the next ask makes no request', async () => {
		const { store, getMountainIndex, states, advance } = storeAnswering(REFRESHED);

		store.seed([indexEntry('aconcagua', 'Aconcagua')]);
		advance(999);
		await store.request();

		expect(states).toEqual(['ready']);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
		expect(getMountainIndex).not.toHaveBeenCalled();
	});

	it('refreshes a seeded index once it is older than the maximum age', async () => {
		const { store, getMountainIndex, advance } = storeAnswering(REFRESHED);
		store.seed([indexEntry('aconcagua', 'Aconcagua')]);

		advance(1_000);
		await store.request();

		expect(getMountainIndex).toHaveBeenCalledOnce();
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua', 'mont-blanc']);
	});

	it('replaces a failed index with a seeded one', async () => {
		const { store } = storeAnswering({ kind: 'unreachable' });
		await store.request();

		store.seed([indexEntry('mont-blanc', 'Mont Blanc')]);

		expect(slugsOf(store.getSnapshot())).toEqual(['mont-blanc']);
	});
});

describe('MountainIndexStore refresh', () => {
	it('renews the age without notifying when the refreshed index is identical', async () => {
		const { store, getMountainIndex, states, advance } = storeAnswering(FOUND, {
			kind: 'found',
			mountains: [indexEntry('aconcagua', 'Aconcagua')]
		});
		await store.request();
		const before = store.getSnapshot();
		advance(1_000);

		await store.request();
		advance(999);
		await store.request();

		expect(store.getSnapshot()).toBe(before);
		expect(states).toEqual(['loading', 'ready']);
		expect(getMountainIndex).toHaveBeenCalledTimes(2);
	});

	it('serves translated names and drops mountains the refresh no longer lists', async () => {
		const { store, advance } = storeAnswering(
			{
				kind: 'found',
				mountains: [indexEntry('matterhorn', 'Matterhorn'), indexEntry('elbrus', 'Elbrus')]
			},
			{
				kind: 'found',
				mountains: [indexEntry('matterhorn', 'Cervino', { searchNames: ['Matterhorn'] })]
			}
		);
		await store.request();
		const search = (query: string) => {
			const state = store.getSnapshot();
			return state.status === 'ready'
				? findMountains(prepareIndex(state.mountains), query).map((entry) => entry.slug)
				: [];
		};
		expect(search('cervino')).toEqual([]);
		expect(search('elbrus')).toEqual(['elbrus']);
		advance(1_000);

		await store.request();

		expect(search('cervino')).toEqual(['matterhorn']);
		expect(search('matterhorn')).toEqual(['matterhorn']);
		expect(search('elbrus')).toEqual([]);
	});

	it('keeps each language in its own store, however the answers interleave', async () => {
		const english = deferred<MountainIndexResult>();
		const spanish = deferred<MountainIndexResult>();
		const getMountainIndex = vi.fn(({ locale }: { locale?: string } = {}) =>
			locale === 'es' ? spanish.promise : english.promise
		);
		const stores = {
			en: new MountainIndexStore({ api: { getMountainIndex }, locale: 'en' }),
			es: new MountainIndexStore({ api: { getMountainIndex }, locale: 'es' })
		};

		const loading = [
			stores.en.request(),
			stores.es.request(),
			stores.en.request(),
			stores.es.request()
		];
		spanish.resolve({ kind: 'found', mountains: [indexEntry('matterhorn', 'Cervino')] });
		english.resolve({ kind: 'found', mountains: [indexEntry('matterhorn', 'Matterhorn')] });
		await Promise.all(loading);

		expect(getMountainIndex).toHaveBeenCalledTimes(2);
		const names = (state: MountainIndexState) =>
			state.status === 'ready' ? state.mountains.map((entry) => entry.name) : [];
		expect(names(stores.en.getSnapshot())).toEqual(['Matterhorn']);
		expect(names(stores.es.getSnapshot())).toEqual(['Cervino']);
	});

	it('refreshes one language without touching the other', async () => {
		let clock = 0;
		const answers: Record<string, MountainIndexResult[]> = {
			en: [FOUND],
			es: [FOUND, REFRESHED]
		};
		const getMountainIndex = vi.fn(async ({ locale = 'en' }: { locale?: string } = {}) =>
			answers[locale]!.shift()!
		);
		const options = { api: { getMountainIndex }, now: () => clock, maxAgeMs: 1_000 };
		const english = new MountainIndexStore({ ...options, locale: 'en' });
		const spanish = new MountainIndexStore({ ...options, locale: 'es' });
		await english.request();
		await spanish.request();
		const before = english.getSnapshot();
		clock += 1_000;

		await spanish.request();

		expect(slugsOf(spanish.getSnapshot())).toEqual(['aconcagua', 'mont-blanc']);
		expect(english.getSnapshot()).toBe(before);
		expect(getMountainIndex).toHaveBeenCalledTimes(3);
	});
});

describe('MountainIndexStore against a seed', () => {
	it('drops the answer of a request made before the seed', async () => {
		const answer = deferred<MountainIndexResult>();
		const { store } = storeAnswering(answer.promise);
		const loading = store.request();

		store.seed([indexEntry('mont-blanc', 'Mont Blanc')]);
		answer.resolve(FOUND);
		await loading;

		expect(slugsOf(store.getSnapshot())).toEqual(['mont-blanc']);
	});

	it('does not replace a seeded index with the failure of an earlier request', async () => {
		const answer = deferred<MountainIndexResult>();
		const { store, getMountainIndex } = storeAnswering(answer.promise);
		const loading = store.request();

		store.seed([indexEntry('mont-blanc', 'Mont Blanc')]);
		answer.resolve({ kind: 'unreachable' });
		await loading;
		await store.request();

		expect(slugsOf(store.getSnapshot())).toEqual(['mont-blanc']);
		expect(getMountainIndex).toHaveBeenCalledTimes(1);
	});
});

describe('MountainIndexStore watching', () => {
	it('asks for the index when watching starts', async () => {
		stubTab();
		const { store, getMountainIndex } = storeAnswering(FOUND);

		store.watch();
		await store.request();

		expect(getMountainIndex).toHaveBeenCalledTimes(1);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
	});

	it.each(['show', 'focus'] as const)('refreshes a stale index when the tab %s', async (event) => {
		const tab = stubTab();
		const { store, getMountainIndex, advance } = storeAnswering(FOUND, REFRESHED);
		const stop = store.watch();
		await store.request();
		advance(1_000);

		tab[event]();
		await store.request();

		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua', 'mont-blanc']);
		expect(getMountainIndex).toHaveBeenCalledTimes(2);
		stop();
	});

	it('makes one request when focus and visibility arrive together', async () => {
		const tab = stubTab();
		const answer = deferred<MountainIndexResult>();
		const { store, getMountainIndex, advance } = storeAnswering(FOUND, answer.promise);
		const stop = store.watch();
		await store.request();
		advance(1_000);

		tab.show();
		tab.focus();
		answer.resolve(REFRESHED);
		await store.request();
		tab.focus();
		tab.show();

		expect(getMountainIndex).toHaveBeenCalledTimes(2);
		stop();
	});

	it('does nothing for a fresh index or while the tab is hidden', async () => {
		const tab = stubTab();
		const { store, getMountainIndex, advance } = storeAnswering(FOUND, REFRESHED);
		const stop = store.watch();
		await store.request();

		advance(999);
		tab.show();
		tab.focus();
		advance(1);
		tab.hide();

		expect(getMountainIndex).toHaveBeenCalledTimes(1);
		stop();
	});

	it('does not retry a failed refresh on every focus', async () => {
		const tab = stubTab();
		const { store, getMountainIndex, advance } = storeAnswering(
			FOUND,
			{ kind: 'unreachable' },
			{ kind: 'unreachable' },
			REFRESHED
		);
		await store.request();
		const stop = store.watch();
		advance(1_000);

		tab.focus();
		await store.request();
		for (let i = 0; i < 5; i++) {
			tab.focus();
			tab.show();
		}
		expect(getMountainIndex).toHaveBeenCalledTimes(2);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);

		advance(500);
		tab.focus();
		await store.request();
		expect(getMountainIndex).toHaveBeenCalledTimes(3);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);

		advance(500);
		tab.show();
		await store.request();
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua', 'mont-blanc']);
		stop();
	});

	it('retries an index that failed to load when the tab comes back, once the backoff passes', async () => {
		const tab = stubTab();
		const { store, getMountainIndex, advance } = storeAnswering({ kind: 'unreachable' }, FOUND);
		const stop = store.watch();
		await store.request();
		expect(store.getSnapshot().status).toBe('failed');

		tab.show();
		expect(getMountainIndex).toHaveBeenCalledTimes(1);
		advance(500);
		tab.show();
		await store.request();

		expect(getMountainIndex).toHaveBeenCalledTimes(2);
		expect(slugsOf(store.getSnapshot())).toEqual(['aconcagua']);
		stop();
	});

	it('shares one pair of listeners between watchers and removes them with the last one', () => {
		const added: string[] = [];
		const removed: string[] = [];
		const target = (name: string) => ({
			addEventListener: (type: string) => added.push(`${name}:${type}`),
			removeEventListener: (type: string) => removed.push(`${name}:${type}`)
		});
		vi.stubGlobal('document', { ...target('document'), visibilityState: 'visible' });
		vi.stubGlobal('window', target('window'));
		const { store } = storeAnswering(FOUND);

		const first = store.watch();
		const second = store.watch();
		expect(added).toEqual(['document:visibilitychange', 'window:focus']);

		first();
		first();
		expect(removed).toEqual([]);
		second();
		expect(removed).toEqual(['document:visibilitychange', 'window:focus']);
	});

	it('stops reacting to the tab once the last watcher has gone', async () => {
		const tab = stubTab();
		const { store, getMountainIndex, advance } = storeAnswering(FOUND, REFRESHED);
		const stop = store.watch();
		await store.request();
		advance(1_000);

		stop();
		tab.show();
		tab.focus();

		expect(getMountainIndex).toHaveBeenCalledTimes(1);
	});
});
