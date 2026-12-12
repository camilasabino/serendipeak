import { describe, expect, it } from 'vitest';
import type { Mountain, TranslationPreviewNotes } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import { FakeMountainApi } from '../api/test-support/FakeMountainApi';
import type { PreviewGrant } from '../editorial/preview/previewGrant';
import { loadMountainRoute, loadPrivatePreview } from './loadMountainRoute';

const mountain = contractFixture('mountain-complete.json') as Mountain;
const notes: TranslationPreviewNotes = {
	locale: 'es',
	inEnglish: [],
	needingReview: [],
	withoutEnglish: []
};
const translated: Mountain = { ...mountain, contentLocale: 'es', translationPreview: notes };
const english: PreviewGrant = { token: 'abc:def', slug: mountain.slug, locale: 'en' };
const spanish: PreviewGrant = { token: 'ghi:jkl', slug: mountain.slug, locale: 'es' };

const PRIVATE = {
	status: 200,
	cacheControl: 'private, no-store',
	noindex: true
};

describe('loadPrivatePreview', () => {
	it('serves the English draft as a private, unindexed preview and asks no other door', async () => {
		const api = new FakeMountainApi({ preview: { kind: 'found', mountain } });

		const load = await loadPrivatePreview(api, mountain.slug, 'en', english);

		expect(load).toEqual({ model: { kind: 'mountain', mountain, preview: true }, ...PRIVATE });
		expect(api.getMountainPreviewCalls).toEqual(['abc:def']);
		expect(api.getTranslationPreviewCalls).toEqual([]);
		expect(api.getMountainCalls).toEqual([]);
	});

	it('serves the translation draft through the translation door only', async () => {
		const api = new FakeMountainApi({
			translationPreview: { kind: 'found', mountain: translated }
		});

		const load = await loadPrivatePreview(api, mountain.slug, 'es', spanish);

		expect(load).toEqual({
			model: { kind: 'mountain', mountain: translated, preview: true },
			...PRIVATE
		});
		expect(api.getTranslationPreviewCalls).toEqual(['ghi:jkl']);
		expect(api.getMountainPreviewCalls).toEqual([]);
		expect(api.getMountainCalls).toEqual([]);
	});

	it.each([
		['another mountain', 'other-peak', 'es', spanish],
		['another language (English page, Spanish grant)', mountain.slug, 'en', spanish],
		['another language (Spanish page, English grant)', mountain.slug, 'es', english],
		['no grant', mountain.slug, 'es', undefined]
	] as const)('does not spend a token on %s', async (_name, slug, locale, grant) => {
		const api = new FakeMountainApi({
			preview: { kind: 'found', mountain },
			translationPreview: { kind: 'found', mountain: translated }
		});

		expect(await loadPrivatePreview(api, slug, locale, grant)).toBeUndefined();
		expect(api.getMountainPreviewCalls).toEqual([]);
		expect(api.getTranslationPreviewCalls).toEqual([]);
	});

	it.each([
		['not found', { kind: 'not-found' }],
		['unreachable', { kind: 'unreachable' }],
		['an api error', { kind: 'api-error', status: 401 }]
	] as const)('opens nothing when the translation door answers %s', async (_name, answer) => {
		const api = new FakeMountainApi({ translationPreview: answer });

		expect(await loadPrivatePreview(api, mountain.slug, 'es', spanish)).toBeUndefined();
	});

	it('refuses a document that answers for another slug', async () => {
		const renamed = { ...translated, slug: 'renamed-peak' };
		const api = new FakeMountainApi({ translationPreview: { kind: 'found', mountain: renamed } });

		expect(await loadPrivatePreview(api, mountain.slug, 'es', spanish)).toBeUndefined();
	});

	it('refuses a Spanish preview that does not say it is one, or says it is another language', async () => {
		const plain = new FakeMountainApi({ translationPreview: { kind: 'found', mountain } });
		const other = new FakeMountainApi({
			translationPreview: {
				kind: 'found',
				mountain: { ...translated, translationPreview: { ...notes, locale: 'en' } }
			}
		});

		expect(await loadPrivatePreview(plain, mountain.slug, 'es', spanish)).toBeUndefined();
		expect(await loadPrivatePreview(other, mountain.slug, 'es', spanish)).toBeUndefined();
	});

	it('refuses an English preview that turns out to be a translation document', async () => {
		const api = new FakeMountainApi({ preview: { kind: 'found', mountain: translated } });

		expect(await loadPrivatePreview(api, mountain.slug, 'en', english)).toBeUndefined();
	});
});

describe('loadMountainRoute', () => {
	const request = {
		slug: mountain.slug,
		locale: 'en' as const,
		preview: false,
		previewData: undefined as unknown,
		languageServed: true
	};

	it('serves the public page of a served language when nothing private applies', async () => {
		const api = new FakeMountainApi({ mountain: { kind: 'found', mountain } });

		const load = await loadMountainRoute(api, request);

		expect(load).toMatchObject({ model: { kind: 'mountain', mountain } });
		expect(load).not.toHaveProperty('noindex');
		expect(api.getMountainPreviewCalls).toEqual([]);
	});

	it('opens the private page when Preview Mode holds a grant for it', async () => {
		const api = new FakeMountainApi({
			translationPreview: { kind: 'found', mountain: translated }
		});

		const load = await loadMountainRoute(api, {
			...request,
			locale: 'es',
			preview: true,
			previewData: spanish
		});

		expect(load).toMatchObject({ model: { preview: true }, noindex: true });
		expect(api.getMountainCalls).toEqual([]);
	});

	it('serves the public page when the cookie holds no usable grant', async () => {
		const api = new FakeMountainApi({ mountain: { kind: 'found', mountain } });

		const load = await loadMountainRoute(api, {
			...request,
			preview: true,
			previewData: { token: 'a b', slug: mountain.slug }
		});

		expect(load).toMatchObject({ model: { kind: 'mountain', mountain } });
		expect(api.getMountainPreviewCalls).toEqual([]);
	});

	it('serves the public page when the API refuses the grant, never a private one', async () => {
		const api = new FakeMountainApi({
			preview: { kind: 'api-error', status: 401 },
			mountain: { kind: 'not-found' }
		});

		const load = await loadMountainRoute(api, { ...request, preview: true, previewData: english });

		expect(load).toMatchObject({ model: { kind: 'error', reason: 'not-found' } });
		expect(load).not.toHaveProperty('noindex');
	});

	it('does not read previewData unless Preview Mode is on', async () => {
		const api = new FakeMountainApi({
			preview: { kind: 'found', mountain },
			mountain: { kind: 'not-found' }
		});

		await loadMountainRoute(api, { ...request, preview: false, previewData: english });

		expect(api.getMountainPreviewCalls).toEqual([]);
	});

	describe('for a language that is off', () => {
		const off = { ...request, locale: 'es' as const, languageServed: false };

		it('has no page for an ordinary request, and asks the API for nothing', async () => {
			const api = new FakeMountainApi({ mountain: { kind: 'found', mountain } });

			expect(await loadMountainRoute(api, off)).toBeUndefined();
			expect(api.getMountainCalls).toEqual([]);
		});

		it.each([
			['a made-up preview', { preview: true, previewData: undefined }],
			['an English grant', { preview: true, previewData: english }],
			[
				'a grant for another mountain',
				{ preview: true, previewData: { ...spanish, slug: 'x-peak' } }
			]
		])('has no page for %s, and never falls back to the public page', async (_name, extra) => {
			const api = new FakeMountainApi({
				mountain: { kind: 'found', mountain },
				translationPreview: { kind: 'found', mountain: translated }
			});

			expect(await loadMountainRoute(api, { ...off, ...extra })).toBeUndefined();
			expect(api.getMountainCalls).toEqual([]);
			expect(api.getTranslationPreviewCalls).toEqual([]);
		});

		it('has no page when the API refuses the grant', async () => {
			const api = new FakeMountainApi({ translationPreview: { kind: 'api-error', status: 401 } });

			expect(
				await loadMountainRoute(api, { ...off, preview: true, previewData: spanish })
			).toBeUndefined();
			expect(api.getMountainCalls).toEqual([]);
		});

		it('opens the private page for a grant the API accepts', async () => {
			const api = new FakeMountainApi({
				translationPreview: { kind: 'found', mountain: translated }
			});

			const load = await loadMountainRoute(api, { ...off, preview: true, previewData: spanish });

			expect(load).toMatchObject({ model: { kind: 'mountain', preview: true }, noindex: true });
			expect(api.getMountainCalls).toEqual([]);
		});
	});
});
