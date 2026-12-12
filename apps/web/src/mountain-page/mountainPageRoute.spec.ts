import type { GetServerSidePropsContext } from 'next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mountain, TranslationPreviewNotes } from '../api/contract';
import { FakeMountainApi } from '../api/test-support/FakeMountainApi';
import { contractFixture } from '../api/test-support/contractFixtures';
import { getServerSideProps } from '../pages/mountains/[slug]';

const api = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock('../api/serverMountainApi', () => ({
	createServerMountainApi: () => api.current
}));

const mountain = contractFixture('mountain-complete.json') as Mountain;

function request(
	slug: string,
	response = { statusCode: 200, setHeader: vi.fn() },
	extra: Partial<GetServerSidePropsContext> = {}
) {
	const context = {
		params: { slug },
		res: response,
		...extra
	} as unknown as GetServerSidePropsContext;

	return { response, result: getServerSideProps(context) };
}

describe('the mountain route', () => {
	beforeEach(() => {
		api.current = new FakeMountainApi({
			mountain: { kind: 'found', mountain: { ...mountain, slug: 'aconcagua-renamed' } }
		});
	});

	it('redirects an old slug permanently to the current address', async () => {
		const { response, result } = request('aconcagua');

		expect(await result).toEqual({
			redirect: { destination: '/mountains/aconcagua-renamed', statusCode: 308 }
		});
		expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
	});

	it('renders the current slug as a page without a redirect', async () => {
		const { response, result } = request('aconcagua-renamed');

		const props = await result;

		expect(props).toHaveProperty('props.model.kind', 'mountain');
		expect(props).not.toHaveProperty('redirect');
		expect(response.statusCode).toBe(200);
	});

	it('passes the configured site origin to the page, or null', async () => {
		vi.stubEnv('SITE_ORIGIN', 'https://serendipeak.example');
		expect(await request('aconcagua-renamed').result).toHaveProperty(
			'props.siteOrigin',
			'https://serendipeak.example'
		);

		vi.stubEnv('SITE_ORIGIN', '');
		expect(await request('aconcagua-renamed').result).toHaveProperty('props.siteOrigin', null);
		vi.unstubAllEnvs();
	});

	it.each(['Aconcagua', 'a--b', 'today', '..'])(
		'keeps a malformed slug (%s) a 404 without asking the API',
		async (slug) => {
			const { response, result } = request(slug);

			expect(await result).toHaveProperty('props.model.reason', 'not-found');
			expect(response.statusCode).toBe(404);
			expect((api.current as FakeMountainApi).getMountainCalls).toEqual([]);
		}
	);

	it('keeps an unknown slug a 404 and an unreachable API a 503', async () => {
		api.current = new FakeMountainApi({ mountain: { kind: 'not-found' } });
		const unknown = request('nowhere');
		expect(await unknown.result).toHaveProperty('props.model.reason', 'not-found');
		expect(unknown.response.statusCode).toBe(404);

		api.current = new FakeMountainApi({ mountain: { kind: 'unreachable' } });
		const unreachable = request('nowhere');
		expect(await unreachable.result).toHaveProperty('props.model.reason', 'unreachable');
		expect(unreachable.response.statusCode).toBe(503);
	});
});

describe('the mountain route in a language that is off', () => {
	const grant = { token: 'abc:def', slug: 'aconcagua', locale: 'es' };
	const notes: TranslationPreviewNotes = {
		locale: 'es',
		inEnglish: [],
		needingReview: [],
		withoutEnglish: []
	};
	const translated: Mountain = { ...mountain, contentLocale: 'es', translationPreview: notes };

	beforeEach(() => {
		vi.stubEnv('LOCALE_STAGE_ES', '');
		api.current = new FakeMountainApi({
			mountain: { kind: 'found', mountain },
			translationPreview: { kind: 'found', mountain: translated }
		});
	});

	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('has no page for an ordinary request, and reads nothing', async () => {
		const { response, result } = request('aconcagua', undefined, { locale: 'es' });

		expect(await result).toEqual({ notFound: true });
		expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'no-store');
		expect((api.current as FakeMountainApi).getMountainCalls).toEqual([]);
	});

	it('has no page for a request whose Preview Mode cookies hold nothing the API accepts', async () => {
		api.current = new FakeMountainApi({
			mountain: { kind: 'found', mountain },
			translationPreview: { kind: 'api-error', status: 401 }
		});

		const { result } = request('aconcagua', undefined, {
			locale: 'es',
			preview: true,
			previewData: grant
		});

		expect(await result).toEqual({ notFound: true });
		expect((api.current as FakeMountainApi).getMountainCalls).toEqual([]);
	});

	it('has no page for a grant made for another mountain or another language', async () => {
		for (const previewData of [
			{ ...grant, slug: 'other-peak' },
			{ ...grant, locale: 'en' }
		]) {
			const { result } = request('aconcagua', undefined, {
				locale: 'es',
				preview: true,
				previewData
			});

			expect(await result).toEqual({ notFound: true });
		}
		expect((api.current as FakeMountainApi).getTranslationPreviewCalls).toEqual([]);
	});

	it('renders the private preview for a grant the API accepts, privately and unindexed', async () => {
		const { response, result } = request('aconcagua', undefined, {
			locale: 'es',
			preview: true,
			previewData: grant
		});

		const props = await result;

		expect(props).toHaveProperty('props.model.preview', true);
		expect(props).toHaveProperty('props.model.mountain.translationPreview.locale', 'es');
		expect(response.setHeader).toHaveBeenCalledWith('Cache-Control', 'private, no-store');
		expect(response.setHeader).toHaveBeenCalledWith('X-Robots-Tag', 'noindex');
		expect(props).toHaveProperty('props.languages.choices', []);
	});

	it('keeps the grant itself out of what the page serializes', async () => {
		const { result } = request('aconcagua', undefined, {
			locale: 'es',
			preview: true,
			previewData: grant
		});

		expect(JSON.stringify(await result)).not.toContain('abc:def');
	});

	it('never changes the English page, which no grant is needed for', async () => {
		const { result } = request('aconcagua', undefined, { locale: 'en' });

		expect(await result).toHaveProperty('props.model.kind', 'mountain');
	});
});
