import { describe, expect, it } from 'vitest';
import type { LocaleStages } from '../i18n/availability';
import { indexableLocales, languageAlternates, localizedUrl } from './languageLinks';

const ORIGIN = 'https://serendipeak.example';
const STAGES = {
	off: { en: 'public', es: 'off' },
	hidden: { en: 'public', es: 'hidden' },
	public: { en: 'public', es: 'public' }
} as const satisfies Record<string, LocaleStages>;

describe('localizedUrl', () => {
	it.each([
		['/', 'en', `${ORIGIN}/`],
		['/', 'es', `${ORIGIN}/es`],
		['/atlas', 'en', `${ORIGIN}/atlas`],
		['/atlas', 'es', `${ORIGIN}/es/atlas`],
		['/mountains/aconcagua', 'es', `${ORIGIN}/es/mountains/aconcagua`]
	] as const)('names %s in %s', (path, locale, url) => {
		expect(localizedUrl(ORIGIN, path, locale)).toBe(url);
	});
});

describe('indexableLocales', () => {
	it('is English alone while Spanish is off or hidden', () => {
		expect(indexableLocales(STAGES.off)).toEqual(['en']);
		expect(indexableLocales(STAGES.hidden)).toEqual(['en']);
	});

	it('adds Spanish once public, for a page that is all interface', () => {
		expect(indexableLocales(STAGES.public)).toEqual(['en', 'es']);
	});

	it('adds Spanish for a page of content only where the content is translated', () => {
		expect(indexableLocales(STAGES.public, ['es'])).toEqual(['en', 'es']);
		expect(indexableLocales(STAGES.public, [])).toEqual(['en']);
		expect(indexableLocales(STAGES.hidden, ['es'])).toEqual(['en']);
	});
});

describe('languageAlternates', () => {
	const request = (overrides: Partial<Parameters<typeof languageAlternates>[0]> = {}) => ({
		origin: ORIGIN,
		path: '/atlas',
		locale: 'en' as const,
		stages: STAGES.public,
		...overrides
	});

	it('pairs English and Spanish with an x-default that is the English page', () => {
		expect(languageAlternates(request())).toEqual([
			{ hrefLang: 'en', href: `${ORIGIN}/atlas` },
			{ hrefLang: 'es', href: `${ORIGIN}/es/atlas` },
			{ hrefLang: 'x-default', href: `${ORIGIN}/atlas` }
		]);
	});

	it('is the same set from either side of the pair, so the two pages are reciprocal', () => {
		for (const path of ['/', '/atlas', '/mountains/aconcagua']) {
			expect(languageAlternates(request({ path, locale: 'es' }))).toEqual(
				languageAlternates(request({ path, locale: 'en' }))
			);
		}
	});

	it('names the home page without a trailing slash in Spanish', () => {
		expect(languageAlternates(request({ path: '/' })).map(({ href }) => href)).toEqual([
			`${ORIGIN}/`,
			`${ORIGIN}/es`,
			`${ORIGIN}/`
		]);
	});

	it.each(['off', 'hidden'] as const)('offers nothing while Spanish is %s', (stage) => {
		expect(languageAlternates(request({ stages: STAGES[stage] }))).toEqual([]);
		expect(languageAlternates(request({ stages: STAGES[stage], locale: 'es' }))).toEqual([]);
	});

	it('offers nothing without a configured origin', () => {
		expect(languageAlternates(request({ origin: null }))).toEqual([]);
	});

	it('offers nothing for a mountain that has no published Spanish translation', () => {
		expect(languageAlternates(request({ translatedIn: [] }))).toEqual([]);
		expect(languageAlternates(request({ translatedIn: [], locale: 'es' }))).toEqual([]);
	});

	it('offers the pair for a translated mountain, from the Spanish page too', () => {
		expect(languageAlternates(request({ translatedIn: ['es'], locale: 'es' }))).toHaveLength(3);
	});

	it('never advertises a locale the site does not support', () => {
		const hrefLangs = languageAlternates(request()).map(({ hrefLang }) => hrefLang);

		expect(hrefLangs.filter((hrefLang) => !['en', 'es', 'x-default'].includes(hrefLang))).toEqual(
			[]
		);
	});
});
