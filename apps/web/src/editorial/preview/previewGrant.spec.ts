import { describe, expect, it } from 'vitest';
import {
	MAX_TOKEN_LENGTH,
	parsePreviewFragment,
	parsePreviewGrant,
	previewPagePath
} from './previewGrant';

const TOKEN = 'eyJtb3VudGFpbiI6IjEifQ:1vHk2x:abc-DEF_123';

describe('parsePreviewGrant', () => {
	it('accepts a token of the signer alphabet with a valid slug', () => {
		expect(parsePreviewGrant({ token: TOKEN, slug: 'draft-peak' })).toEqual({
			token: TOKEN,
			slug: 'draft-peak',
			locale: 'en'
		});
	});

	it('reads a grant that names no language as one for the default language', () => {
		expect(parsePreviewGrant({ token: TOKEN, slug: 'draft-peak' })?.locale).toBe('en');
	});

	it.each(['en', 'es'])('accepts the supported language %s', (locale) => {
		expect(parsePreviewGrant({ token: TOKEN, slug: 'draft-peak', locale })?.locale).toBe(locale);
	});

	it.each([
		['Portuguese', 'pt'],
		['a regional tag', 'es-AR'],
		['an uppercase code', 'ES'],
		['an empty string', ''],
		['null', null],
		['a number', 1],
		['a path', '../es'],
		['a list', ['es']]
	])('refuses %s as the language', (_name, locale) => {
		expect(parsePreviewGrant({ token: TOKEN, slug: 'draft-peak', locale })).toBeUndefined();
	});

	it.each([
		['nothing', undefined],
		['null', null],
		['a string', 'token'],
		['no token', { slug: 'draft-peak' }],
		['an empty token', { token: '', slug: 'draft-peak' }],
		['a non-string token', { token: 12, slug: 'draft-peak' }],
		['a token with a space', { token: 'a b', slug: 'draft-peak' }],
		['a token with a line break', { token: 'abc\r\nX-Injected: 1', slug: 'draft-peak' }],
		['a token with a slash', { token: 'a/b', slug: 'draft-peak' }],
		['an oversized token', { token: 'a'.repeat(MAX_TOKEN_LENGTH + 1), slug: 'draft-peak' }],
		['no slug', { token: TOKEN }],
		['a path as slug', { token: TOKEN, slug: '../admin' }],
		['an absolute URL as slug', { token: TOKEN, slug: 'https://evil.example' }],
		['an uppercase slug', { token: TOKEN, slug: 'Draft-Peak' }],
		['a reserved slug', { token: TOKEN, slug: 'today' }]
	])('refuses %s', (_name, value) => {
		expect(parsePreviewGrant(value)).toBeUndefined();
	});

	it('accepts a token at the size limit', () => {
		const token = 'a'.repeat(MAX_TOKEN_LENGTH);

		expect(parsePreviewGrant({ token, slug: 'draft-peak' })?.token).toBe(token);
	});
});

describe('parsePreviewFragment', () => {
	it('reads the token and the slug from the fragment', () => {
		expect(parsePreviewFragment(`#token=${TOKEN}&slug=draft-peak`)).toEqual({
			token: TOKEN,
			slug: 'draft-peak',
			locale: 'en'
		});
	});

	it('reads the language of a translation preview link', () => {
		expect(parsePreviewFragment(`#token=${TOKEN}&slug=draft-peak&locale=es`)).toEqual({
			token: TOKEN,
			slug: 'draft-peak',
			locale: 'es'
		});
	});

	it.each(['pt', 'ES', '', 'es-AR'])('refuses a link naming the language %j', (locale) => {
		expect(
			parsePreviewFragment(`#token=${TOKEN}&slug=draft-peak&locale=${locale}`)
		).toBeUndefined();
	});

	it('addresses the page of the grant in its own language', () => {
		expect(previewPagePath({ slug: 'draft-peak', locale: 'en' })).toBe('/mountains/draft-peak');
		expect(previewPagePath({ slug: 'draft-peak', locale: 'es' })).toBe('/es/mountains/draft-peak');
	});

	it('reads a fragment without the leading hash', () => {
		expect(parsePreviewFragment(`slug=draft-peak&token=${TOKEN}`)?.slug).toBe('draft-peak');
	});

	it.each(['', '#', '#token=abc', '#slug=draft-peak', `#token=${TOKEN}&slug=a%2Fb`])(
		'refuses %j',
		(hash) => {
			expect(parsePreviewFragment(hash)).toBeUndefined();
		}
	);

	it('decodes a percent-encoded colon in the token', () => {
		expect(parsePreviewFragment('#token=a%3Ab&slug=draft-peak')?.token).toBe('a:b');
	});
});
