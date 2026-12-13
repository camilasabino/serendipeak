import { describe, expect, it } from 'vitest';
import type { LocaleStages } from '../i18n/availability';
import { buildSitemapXml, escapeXml, sitemapPages } from './sitemap';

const ORIGIN = 'https://serendipeak.example';
const OFF: LocaleStages = { en: 'public', es: 'off' };
const HIDDEN: LocaleStages = { en: 'public', es: 'hidden' };
const PUBLIC: LocaleStages = { en: 'public', es: 'public' };

function locs(xml: string): string[] {
	return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]!);
}

const pathsOf = (slugs: string[], stages = OFF) => sitemapPages(slugs, stages).map((p) => p.path);

describe('sitemapPages', () => {
	it('lists the static pages before the mountains, sorted by slug', () => {
		expect(pathsOf(['k2', 'aconcagua', 'denali'])).toEqual([
			'/',
			'/atlas',
			'/discoveries',
			'/about',
			'/mountains/aconcagua',
			'/mountains/denali',
			'/mountains/k2'
		]);
	});

	it('is independent of the order the index arrives in', () => {
		expect(pathsOf(['b', 'a', 'c'])).toEqual(pathsOf(['c', 'b', 'a']));
	});

	it('collapses repeated slugs', () => {
		expect(pathsOf(['a', 'a', 'b']).filter((path) => path === '/mountains/a')).toHaveLength(1);
	});

	it('lists only the static pages for an empty catalog', () => {
		expect(pathsOf([])).toEqual(['/', '/atlas', '/discoveries', '/about']);
	});

	it('encodes a slug the way the mountain links do', () => {
		expect(pathsOf(['a b'])).toContain('/mountains/a%20b');
	});

	it.each([
		['off', OFF],
		['hidden', HIDDEN]
	])('lists English alone while Spanish is %s, translated or not', (_name, stages) => {
		const pages = sitemapPages(['a'], stages, { es: new Set(['a']) });

		expect(pages.every(({ locales }) => locales.join() === 'en')).toBe(true);
	});

	it('lists a static page in every public language', () => {
		expect(sitemapPages([], PUBLIC).map(({ locales }) => locales.join())).toEqual([
			'en,es',
			'en,es',
			'en,es',
			'en,es'
		]);
	});

	it('lists a mountain in Spanish only while its translation is published', () => {
		const pages = sitemapPages(['a', 'b'], PUBLIC, { es: new Set(['a']) });

		expect(pages.filter(({ path }) => path.startsWith('/mountains/'))).toEqual([
			{ path: '/mountains/a', locales: ['en', 'es'] },
			{ path: '/mountains/b', locales: ['en'] }
		]);
	});
});

describe('buildSitemapXml', () => {
	const english = (slugs: string[]) => buildSitemapXml(ORIGIN, sitemapPages(slugs, OFF));

	it('is a urlset in the sitemap namespace with an XML declaration', () => {
		const xml = english(['aconcagua']);

		expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
		expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
		expect(xml.trimEnd().endsWith('</urlset>')).toBe(true);
	});

	it('makes every location absolute on the given origin', () => {
		expect(locs(english(['aconcagua']))).toEqual([
			`${ORIGIN}/`,
			`${ORIGIN}/atlas`,
			`${ORIGIN}/discoveries`,
			`${ORIGIN}/about`,
			`${ORIGIN}/mountains/aconcagua`
		]);
	});

	it('is the plain document, one location per entry, while English is the only language', () => {
		const xml = english(['aconcagua']);

		expect(xml).not.toMatch(/xhtml|hreflang/);
		expect(xml).toContain(`  <url><loc>${ORIGIN}/atlas</loc></url>\n`);
	});

	it('omits lastmod, changefreq and priority', () => {
		expect(english(['aconcagua'])).not.toMatch(/lastmod|changefreq|priority/);
	});

	it('escapes every location, whatever the origin and slugs contain', () => {
		const xml = buildSitemapXml('https://a.example/?a=1&b=<2>', sitemapPages(['x&y'], OFF));

		expect(xml).toContain('<loc>https://a.example/?a=1&amp;b=&lt;2&gt;/atlas</loc>');
		expect(xml).toContain('/mountains/x%26y</loc>');
		expect(xml).not.toMatch(/<loc>[^<]*&(?!amp;|lt;|gt;|quot;|apos;)/);
	});

	describe('with Spanish public', () => {
		const xml = buildSitemapXml(ORIGIN, sitemapPages(['a', 'b'], PUBLIC, { es: new Set(['a']) }));

		it('declares the xhtml namespace the alternates use', () => {
			expect(xml).toContain('xmlns:xhtml="http://www.w3.org/1999/xhtml"');
		});

		it('lists each address of a pair, English unprefixed and Spanish prefixed', () => {
			expect(locs(xml)).toEqual([
				`${ORIGIN}/`,
				`${ORIGIN}/es`,
				`${ORIGIN}/atlas`,
				`${ORIGIN}/es/atlas`,
				`${ORIGIN}/discoveries`,
				`${ORIGIN}/es/discoveries`,
				`${ORIGIN}/about`,
				`${ORIGIN}/es/about`,
				`${ORIGIN}/mountains/a`,
				`${ORIGIN}/es/mountains/a`,
				`${ORIGIN}/mountains/b`
			]);
		});

		it('gives both addresses of a pair the same, complete set of alternates', () => {
			const entries = xml.split('\n').filter((line) => line.includes('/mountains/a<'));
			const alternates = (line: string) => line.slice(line.indexOf('</loc>'));

			expect(entries).toHaveLength(2);
			expect(alternates(entries[0]!)).toBe(alternates(entries[1]!));
			expect(alternates(entries[0]!)).toBe(
				`</loc><xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}/mountains/a"/>` +
					`<xhtml:link rel="alternate" hreflang="es" href="${ORIGIN}/es/mountains/a"/>` +
					`<xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}/mountains/a"/></url>`
			);
		});

		it('gives an untranslated mountain no alternates and no Spanish address', () => {
			const entry = xml.split('\n').find((line) => line.includes('/mountains/b<'));

			expect(entry).toBe(`  <url><loc>${ORIGIN}/mountains/b</loc></url>`);
			expect(xml).not.toContain('/es/mountains/b');
		});

		it('keeps every address unique', () => {
			expect(new Set(locs(xml)).size).toBe(locs(xml).length);
		});
	});
});

describe('the complete public catalog', () => {
	it('lists 158 unique addresses for 75 translated mountains', () => {
		const slugs = Array.from({ length: 75 }, (_, index) => `mountain-${index}`);
		const xml = buildSitemapXml(ORIGIN, sitemapPages(slugs, PUBLIC, { es: new Set(slugs) }));
		const addresses = [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => match[1]);

		expect(addresses).toHaveLength(158);
		expect(new Set(addresses).size).toBe(158);
	});
});

describe('escapeXml', () => {
	it('escapes ampersand first so entities are not escaped twice', () => {
		expect(escapeXml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&apos;');
	});
});
