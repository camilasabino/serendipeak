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

	describe('with the cookies of a preview session', () => {
		const withSession = (stage: LocaleStages['es'], pathname: string) =>
			localeAccess('es', pathname, stages(stage), true);

		it('lets a language that is off reach a mountain page, to be judged there', () => {
			expect(withSession('off', '/mountains/aconcagua')).toBe('serve-private');
		});

		it.each([
			'/',
			'/atlas',
			'/about',
			'/discoveries',
			'/mountains',
			'/mountains/',
			'/mountains/aconcagua/extra',
			'/mountains/today',
			'/mountains/Aconcagua',
			'/mountains/../atlas',
			'/mountain/aconcagua'
		])('still withholds %s from a language that is off', (pathname) => {
			expect(withSession('off', pathname)).toBe('not-found');
		});

		it('never opens a language that is off without the cookies', () => {
			expect(localeAccess('es', '/mountains/aconcagua', stages('off'), false)).toBe('not-found');
			expect(localeAccess('es', '/mountains/aconcagua', stages('off'))).toBe('not-found');
		});

		it.each(['/preview', '/editorial/camera'])(
			'keeps %s out of reach of any session',
			(pathname) => {
				expect(withSession('off', pathname)).toBe('not-found');
				expect(withSession('public', pathname)).toBe('not-found');
			}
		);

		it('changes nothing for a language that is served', () => {
			expect(withSession('hidden', '/mountains/aconcagua')).toBe('serve-unindexed');
			expect(withSession('public', '/mountains/aconcagua')).toBe('serve');
			expect(withSession('hidden', '/atlas')).toBe('serve-unindexed');
		});

		it('never touches the default language', () => {
			expect(localeAccess('en', '/mountains/aconcagua', stages('off'), true)).toBe('serve');
		});

		it('refuses a language the site does not have', () => {
			expect(localeAccess('pt', '/mountains/aconcagua', stages('off'), true)).toBe('not-found');
		});
	});
});
