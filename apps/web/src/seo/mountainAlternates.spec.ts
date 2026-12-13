import { describe, expect, it, vi } from 'vitest';
import type { MountainIndexResult } from '../api/contract';
import { FakeMountainApi } from '../api/test-support/FakeMountainApi';
import { indexEntry } from '../api/test-support/indexEntries';
import type { LocaleStages } from '../i18n/availability';
import { translatedLocalesOf } from './mountainAlternates';

const PUBLIC: LocaleStages = { en: 'public', es: 'public' };
const spanishIndex = (contentLocale: 'es' | 'en'): MountainIndexResult => ({
	kind: 'found',
	mountains: [indexEntry('aconcagua', 'Aconcagua', { contentLocale }), indexEntry('k2', 'K2')]
});

describe('translatedLocalesOf', () => {
	it('asks nothing of the API while no other language is public', async () => {
		const api = new FakeMountainApi({ indexes: { es: spanishIndex('es') } });

		for (const es of ['off', 'hidden'] as const) {
			expect(
				await translatedLocalesOf(api, { slug: 'aconcagua' }, 'en', { en: 'public', es })
			).toEqual([]);
		}
		expect(api.getMountainIndexCalls).toBe(0);
	});

	it('reads a Spanish page’s own language from its document, without another request', async () => {
		const api = new FakeMountainApi();

		expect(
			await translatedLocalesOf(api, { slug: 'a', contentLocale: 'es' }, 'es', PUBLIC)
		).toEqual(['es']);
		expect(
			await translatedLocalesOf(api, { slug: 'a', contentLocale: 'en' }, 'es', PUBLIC)
		).toEqual([]);
		expect(api.getMountainIndexCalls).toBe(0);
	});

	it('asks the Spanish index from an English page, and finds a published translation', async () => {
		const api = new FakeMountainApi({ indexes: { es: spanishIndex('es') } });

		expect(await translatedLocalesOf(api, { slug: 'aconcagua' }, 'en', PUBLIC)).toEqual(['es']);
		expect(api.getMountainIndexOptions).toEqual([{ locale: 'es' }]);
	});

	it('leaves Spanish out for a mountain still in English there', async () => {
		const api = new FakeMountainApi({ indexes: { es: spanishIndex('es') } });

		expect(await translatedLocalesOf(api, { slug: 'k2' }, 'en', PUBLIC)).toEqual([]);
		expect(
			await translatedLocalesOf(
				new FakeMountainApi({ indexes: { es: spanishIndex('en') } }),
				{ slug: 'aconcagua' },
				'en',
				PUBLIC
			)
		).toEqual([]);
	});

	it.each<[string, MountainIndexResult]>([
		['unreachable', { kind: 'unreachable' }],
		['an API error', { kind: 'api-error', status: 500 }]
	])('leaves Spanish out, without failing, when the index is %s', async (_name, es) => {
		expect(
			await translatedLocalesOf(
				new FakeMountainApi({ indexes: { es } }),
				{ slug: 'aconcagua' },
				'en',
				PUBLIC
			)
		).toEqual([]);
	});

	it('leaves Spanish out when the request throws', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const api = new FakeMountainApi();
		api.getMountainIndex = () => Promise.reject(new Error('socket hang up'));

		expect(await translatedLocalesOf(api, { slug: 'a' }, 'en', PUBLIC)).toEqual([]);
	});
});
