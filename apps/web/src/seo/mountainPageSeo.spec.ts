import { describe, expect, it, vi } from 'vitest';
import type { DailyMountain, Mountain, MountainIndexResult } from '../api/contract';
import { contractFixture } from '../api/test-support/contractFixtures';
import { FakeMountainApi } from '../api/test-support/FakeMountainApi';
import { indexEntry } from '../api/test-support/indexEntries';
import { alternatesForPage } from './mountainPageSeo';

const ORIGIN = 'https://serendipeak.example';
const PUBLIC = { SITE_ORIGIN: ORIGIN, LOCALE_STAGE_ES: 'public' };
const complete = contractFixture('mountain-complete.json') as Mountain;
const daily = contractFixture('daily-mountain.json') as DailyMountain;
const spanish = (contentLocale: 'es' | 'en'): MountainIndexResult => ({
	kind: 'found',
	mountains: [indexEntry(complete.slug, complete.name, { contentLocale })]
});
const hrefs = (alternates: { href: string }[]) => alternates.map(({ href }) => href);

describe('alternatesForPage', () => {
	it('leaves an English page without alternates when the Spanish index cannot be read', async () => {
		const failing = new FakeMountainApi();
		failing.getMountainIndex = () => Promise.reject(new Error('socket hang up'));
		const unavailable = new FakeMountainApi({ indexes: { es: { kind: 'unreachable' } } });
		const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);

		for (const api of [failing, unavailable]) {
			await expect(
				alternatesForPage(api, { kind: 'mountain', mountain: complete }, 'en', PUBLIC)
			).resolves.toEqual([]);
		}
		quiet.mockRestore();
	});

	it('pairs a mountain with its Spanish page from the English side', async () => {
		const api = new FakeMountainApi({ indexes: { es: spanish('es') } });

		expect(
			hrefs(await alternatesForPage(api, { kind: 'mountain', mountain: complete }, 'en', PUBLIC))
		).toEqual([
			`${ORIGIN}/mountains/${complete.slug}`,
			`${ORIGIN}/es/mountains/${complete.slug}`,
			`${ORIGIN}/mountains/${complete.slug}`
		]);
	});

	it('gives the Spanish page the same set, from its own document', async () => {
		const api = new FakeMountainApi({ indexes: { es: spanish('es') } });
		const english = await alternatesForPage(
			api,
			{ kind: 'mountain', mountain: complete },
			'en',
			PUBLIC
		);
		const fromSpanish = await alternatesForPage(
			new FakeMountainApi(),
			{ kind: 'mountain', mountain: { ...complete, contentLocale: 'es' } },
			'es',
			PUBLIC
		);

		expect(fromSpanish).toEqual(english);
	});

	it('offers nothing for a mountain whose Spanish page is its English text', async () => {
		const fromEnglish = await alternatesForPage(
			new FakeMountainApi({ indexes: { es: spanish('en') } }),
			{ kind: 'mountain', mountain: complete },
			'en',
			PUBLIC
		);
		const fromSpanish = await alternatesForPage(
			new FakeMountainApi(),
			{ kind: 'mountain', mountain: { ...complete, contentLocale: 'en' } },
			'es',
			PUBLIC
		);

		expect(fromEnglish).toEqual([]);
		expect(fromSpanish).toEqual([]);
	});

	it.each(['', 'off', 'hidden'])(
		'offers nothing and asks nothing while LOCALE_STAGE_ES is "%s"',
		async (stage) => {
			const api = new FakeMountainApi({ indexes: { es: spanish('es') } });
			const env = { SITE_ORIGIN: ORIGIN, LOCALE_STAGE_ES: stage };

			expect(
				await alternatesForPage(api, { kind: 'mountain', mountain: complete }, 'en', env)
			).toEqual([]);
			expect(await alternatesForPage(api, { kind: 'daily', daily }, 'en', env)).toEqual([]);
			expect(api.getMountainIndexCalls).toBe(0);
		}
	);

	it('pairs the home page for the daily page, whatever its mountain is', async () => {
		const api = new FakeMountainApi();

		expect(hrefs(await alternatesForPage(api, { kind: 'daily', daily }, 'es', PUBLIC))).toEqual([
			`${ORIGIN}/`,
			`${ORIGIN}/es`,
			`${ORIGIN}/`
		]);
		expect(api.getMountainIndexCalls).toBe(0);
	});

	it('never advertises a private preview, a failure or a page without an origin', async () => {
		const api = new FakeMountainApi({ indexes: { es: spanish('es') } });

		expect(
			await alternatesForPage(
				api,
				{ kind: 'mountain', mountain: { ...complete, contentLocale: 'es' }, preview: true },
				'es',
				PUBLIC
			)
		).toEqual([]);
		expect(
			await alternatesForPage(api, { kind: 'error', reason: 'unreachable' }, 'es', PUBLIC)
		).toEqual([]);
		expect(
			await alternatesForPage(api, { kind: 'mountain', mountain: complete }, 'en', {
				LOCALE_STAGE_ES: 'public'
			})
		).toEqual([]);
		expect(api.getMountainIndexCalls).toBe(0);
	});
});
