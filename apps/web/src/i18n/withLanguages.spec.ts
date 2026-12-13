import type { GetServerSidePropsContext } from 'next';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pageLanguages } from './languageProps';
import { languageAvailability, withLanguages } from './withLanguages';

const context = (locale: string, preview = false) =>
	({ locale, preview }) as unknown as GetServerSidePropsContext;

describe('languageAvailability', () => {
	it('offers no choice and stays indexable in the default language while the other is hidden', () => {
		expect(languageAvailability(context('en'), { LOCALE_STAGE_ES: 'hidden' })).toEqual({
			choices: [],
			indexable: true
		});
	});

	it('offers the way back and asks not to be indexed in a hidden language', () => {
		expect(languageAvailability(context('es'), { LOCALE_STAGE_ES: 'hidden' })).toEqual({
			choices: ['en', 'es'],
			indexable: false
		});
	});

	it('offers both public languages from either', () => {
		const env = { LOCALE_STAGE_ES: 'public' };

		expect(languageAvailability(context('en'), env).choices).toEqual(['en', 'es']);
		expect(languageAvailability(context('es'), env).indexable).toBe(true);
	});

	it('offers no choice on a preview, which is private to its own page', () => {
		expect(
			languageAvailability(context('en', true), { LOCALE_STAGE_ES: 'public' }).choices
		).toEqual([]);
	});
});

describe('withLanguages', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it('adds the availability to the props of a page that renders', async () => {
		vi.stubEnv('LOCALE_STAGE_ES', 'hidden');
		const getServerSideProps = withLanguages(async () => ({ props: { title: 'Atlas' } }));

		const result = await getServerSideProps(context('en'));

		expect(result).toEqual({
			props: { title: 'Atlas', languages: { choices: [], indexable: true } }
		});
	});

	it('keeps a page out of the index when its content is not in its language, and only then', async () => {
		vi.stubEnv('LOCALE_STAGE_ES', 'public');
		const page = (indexed: boolean) =>
			withLanguages(
				async () => ({ props: { title: 'Aconcagua' } }),
				() => indexed
			);

		expect((await page(false)(context('es'))) as never).toMatchObject({
			props: { languages: { choices: ['en', 'es'], indexable: false } }
		});
		expect((await page(true)(context('es'))) as never).toMatchObject({
			props: { languages: { indexable: true } }
		});
	});

	it('tells the content check the language of the request', async () => {
		vi.stubEnv('LOCALE_STAGE_ES', 'public');
		const seen: string[] = [];
		const page = withLanguages(
			async () => ({ props: {} }),
			(_props, locale) => seen.push(locale) > 0
		);

		await page(context('es'));
		await page(context('en'));

		expect(seen).toEqual(['es', 'en']);
	});

	it('does not make a page indexable that its language does not allow', async () => {
		vi.stubEnv('LOCALE_STAGE_ES', 'hidden');
		const page = withLanguages(
			async () => ({ props: {} }),
			() => true
		);

		expect((await page(context('es'))) as never).toMatchObject({
			props: { languages: { indexable: false } }
		});
	});

	it('passes redirects and not-found answers through untouched', async () => {
		const redirect = { redirect: { destination: '/es/atlas', permanent: false } } as const;

		expect(await withLanguages(async () => redirect)(context('es'))).toBe(redirect);
		expect(await withLanguages(async () => ({ notFound: true }) as const)(context('es'))).toEqual({
			notFound: true
		});
	});
});

describe('pageLanguages', () => {
	it('reads the availability a page carries', () => {
		const languages = { choices: ['en', 'es'], indexable: false };

		expect(pageLanguages({ languages }, 'en')).toEqual(languages);
		expect(pageLanguages({ languages }, 'es')).toEqual(languages);
	});

	it('offers nothing on a page without one in the default language', () => {
		expect(pageLanguages({}, 'en')).toBeUndefined();
		expect(pageLanguages({ languages: null }, 'en')).toBeUndefined();
		expect(
			pageLanguages({ languages: { choices: ['pt'], indexable: true } }, 'en')
		).toBeUndefined();
		expect(pageLanguages({ languages: { choices: [] } }, 'en')).toBeUndefined();
	});

	it('offers the way back, unindexed, on a page without one in another language', () => {
		expect(pageLanguages({}, 'es')).toEqual({ choices: ['en', 'es'], indexable: false });
	});
});
