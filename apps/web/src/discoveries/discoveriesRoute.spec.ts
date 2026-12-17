import type { GetServerSidePropsContext } from 'next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMountainApi } from '../api/test-support/FakeMountainApi';
import { getServerSideProps } from '../pages/discoveries';
import { archivePage, discovery } from './test-support';

const api = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('../api/serverMountainApi', () => ({
	createServerMountainApi: () => api.current
}));

const PAGE = archivePage([discovery('2026-11-28')], '2026-11-28');

function serve(query: Record<string, string | string[]>) {
	const res = { statusCode: 200, setHeader: vi.fn() };
	const result = getServerSideProps({ res, query } as unknown as GetServerSidePropsContext);

	return { res, result };
}

beforeEach(() => {
	vi.stubEnv('SITE_ORIGIN', 'https://serendipeak.example');
	vi.stubEnv('LOCALE_STAGE_ES', '');
	api.current = new FakeMountainApi({ pastDiscoveries: { kind: 'found', page: PAGE } });
});

afterEach(() => {
	vi.unstubAllEnvs();
});

describe('the discoveries route', () => {
	it('renders the newest page with its canonical address and public caching', async () => {
		const { res, result } = serve({});

		expect(await result).toEqual({
			props: {
				archive: { kind: 'page', page: PAGE, before: null },
				alternates: [],
				canonicalUrl: 'https://serendipeak.example/discoveries',
				siteOrigin: 'https://serendipeak.example',
				languages: { choices: [], indexable: true }
			}
		});
		expect(res.statusCode).toBe(200);
		expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'public, max-age=0, s-maxage=300');
	});

	it('renders an older page without a canonical address', async () => {
		const { result } = serve({ before: '2026-11-20' });

		expect(await result).toMatchObject({
			props: { canonicalUrl: null, archive: { before: '2026-11-20' } }
		});
	});

	it('answers an unreadable cursor with the not found page', async () => {
		const { result } = serve({ before: 'yesterday' });

		expect(await result).toEqual({ notFound: true });
		expect((api.current as FakeMountainApi).getPastDiscoveriesCalls).toEqual([]);
	});

	it('renders the failure with its status and never caches it', async () => {
		api.current = new FakeMountainApi({ pastDiscoveries: { kind: 'unreachable' } });
		const { res, result } = serve({});

		expect(await result).toMatchObject({ props: { archive: { kind: 'unavailable' } } });
		expect(res.statusCode).toBe(503);
		expect(res.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
	});
});
