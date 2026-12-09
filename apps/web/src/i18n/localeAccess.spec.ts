import { describe, expect, it } from 'vitest';
import type { LocaleStages } from './availability';
import { localeAccess } from './localeAccess';

const stages = (es: LocaleStages['es']): LocaleStages => ({ en: 'public', es });

describe('localeAccess', () => {
	it('never touches the default language, whatever the stages', () => {
		for (const stage of ['off', 'hidden', 'public'] as const) {
			expect(localeAccess('en', '/atlas', stages(stage))).toBe('serve');
			expect(localeAccess(undefined, '/atlas', stages(stage))).toBe('serve');
			expect(localeAccess('en', '/preview', stages(stage))).toBe('serve');
		}
	});

	it('withholds every page of a language that is off', () => {
		expect(localeAccess('es', '/', stages('off'))).toBe('not-found');
		expect(localeAccess('es', '/mountains/aconcagua', stages('off'))).toBe('not-found');
	});

	it('serves a hidden language unindexed and a public one indexed', () => {
		expect(localeAccess('es', '/atlas', stages('hidden'))).toBe('serve-unindexed');
		expect(localeAccess('es', '/atlas', stages('public'))).toBe('serve');
	});

	it.each([
		'/preview',
		'/preview/start',
		'/editorial',
		'/editorial/camera',
		'/qa-loader',
		'/sitemap.xml',
		'/robots.txt'
	])('keeps %s in the default language only', (pathname) => {
		expect(localeAccess('es', pathname, stages('public'))).toBe('not-found');
	});

	it('does not mistake a page that only starts like an unlocalized one', () => {
		expect(localeAccess('es', '/previews', stages('public'))).toBe('serve');
	});

	it('refuses a language the site does not have', () => {
		expect(localeAccess('pt', '/', stages('public'))).toBe('not-found');
	});
});
