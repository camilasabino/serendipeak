import { describe, expect, it, vi } from 'vitest';
import { pageSeo } from './pageSeo';

const ENV = { SITE_ORIGIN: 'https://serendipeak.example' };

describe('pageSeo', () => {
	it('names the English page canonical and offers no alternates while Spanish is off', () => {
		expect(pageSeo('/about', 'en', ENV)).toEqual({
			canonicalUrl: 'https://serendipeak.example/about',
			siteOrigin: 'https://serendipeak.example',
			alternates: []
		});
	});

	it('names the Spanish page canonical for itself while Spanish is hidden, with no alternates', () => {
		expect(pageSeo('/about', 'es', { ...ENV, LOCALE_STAGE_ES: 'hidden' })).toEqual({
			canonicalUrl: 'https://serendipeak.example/es/about',
			siteOrigin: 'https://serendipeak.example',
			alternates: []
		});
	});

	it('pairs the pages once Spanish is public, whatever the stage variable’s case or spacing', () => {
		const seo = pageSeo('/atlas', 'es', { ...ENV, LOCALE_STAGE_ES: ' PUBLIC ' });

		expect(seo.canonicalUrl).toBe('https://serendipeak.example/es/atlas');
		expect(seo.alternates.map(({ hrefLang }) => hrefLang)).toEqual(['en', 'es', 'x-default']);
	});

	it('publishes no absolute address without a valid origin', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);

		expect(pageSeo('/atlas', 'es', { LOCALE_STAGE_ES: 'public' })).toEqual({
			canonicalUrl: null,
			siteOrigin: null,
			alternates: []
		});
	});

	it('reads an invalid stage as off', () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);

		expect(pageSeo('/atlas', 'en', { ...ENV, LOCALE_STAGE_ES: 'launched' }).alternates).toEqual([]);
	});
});
