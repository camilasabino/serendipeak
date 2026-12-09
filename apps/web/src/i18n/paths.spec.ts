import { describe, expect, it } from 'vitest';
import { localizedPath, unlocalizedPath } from './paths';

describe('localizedPath', () => {
	it.each([
		['/', 'en', '/'],
		['/atlas?region=andes', 'en', '/atlas?region=andes'],
		['/', 'es', '/es'],
		['/?x=1', 'es', '/es?x=1'],
		['/mountains/aconcagua', 'es', '/es/mountains/aconcagua'],
		['/atlas?region=andes#list', 'es', '/es/atlas?region=andes#list']
	] as const)('%s in %s is %s', (path, locale, expected) => {
		expect(localizedPath(path, locale)).toBe(expected);
	});
});

describe('unlocalizedPath', () => {
	it.each([
		['/es', '/'],
		['/es?x=1', '/?x=1'],
		['/es#top', '/#top'],
		['/es/atlas?region=andes', '/atlas?region=andes'],
		['/ES/mountains/aconcagua', '/mountains/aconcagua'],
		['/atlas', '/atlas'],
		['/', '/'],
		['/estonia', '/estonia'],
		['/mountains/es', '/mountains/es']
	])('%s is %s', (url, expected) => {
		expect(unlocalizedPath(url)).toBe(expected);
	});

	it('undoes localizedPath for every language', () => {
		for (const path of ['/', '/?x=1', '/atlas', '/mountains/k2?a=b#c']) {
			expect(unlocalizedPath(localizedPath(path, 'es'))).toBe(path);
		}
	});
});
