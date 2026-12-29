import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { anchorsOf, countOf, hasEmptyElement, textsOf } from '../mountain-page/test-support/markup';
import { DiscoveriesPage } from './DiscoveriesPage';
import { DISCOVERIES_COPY } from './discoveriesCopy';
import type { ArchiveView } from './loadDiscoveriesPage';
import { ACONCAGUA, archivePage, discovery, EVEREST } from './test-support';

const { lede: DISCOVERIES_LEDE, description: DISCOVERIES_DESCRIPTION } = DISCOVERIES_COPY.en;

vi.mock('next/head', () => ({
	default: ({ children }: { children: ReactNode }) => <>{children}</>
}));

const CANONICAL = 'https://serendipeak.example/discoveries';

function render(archive: ArchiveView, canonicalUrl: string | null = CANONICAL): string {
	return renderToStaticMarkup(
		<DiscoveriesPage
			archive={archive}
			canonicalUrl={canonicalUrl}
			siteOrigin="https://serendipeak.example"
		/>
	);
}

function newest(...args: Parameters<typeof archivePage>): ArchiveView {
	return { kind: 'page', page: archivePage(...args), before: null };
}

const HISTORY = newest(
	[
		discovery('2026-12-01', EVEREST),
		discovery('2026-11-28', null),
		discovery('2026-11-27', ACONCAGUA),
		discovery('2026-11-03', ACONCAGUA)
	],
	'2026-11-03'
);

describe('the archive page', () => {
	const html = render(HISTORY);

	it('is titled Past discoveries with its introduction and description', () => {
		expect(textsOf(html, 'title')).toEqual(['Past discoveries · SerendiPeak']);
		expect(textsOf(html, 'h1')).toEqual(['Past discoveries']);
		expect(html).toContain(DISCOVERIES_LEDE);
		expect(html).toContain(`<meta name="description" content="${DISCOVERIES_DESCRIPTION}"/>`);
		expect(countOf(html, 'main')).toBe(1);
	});

	it('names the newest page as canonical and lets it be indexed', () => {
		expect(html).toContain(`<link rel="canonical" href="${CANONICAL}"/>`);
		expect(html).not.toContain('name="robots"');
	});

	it('loads the first drawing at once and leaves the others until they are near', () => {
		const loading = [...html.matchAll(/<img[^>]*loading="([a-z]+)"/g)].map((match) => match[1]);

		expect(loading).toEqual(['eager', 'lazy', 'lazy']);
	});

	it('groups the days under a heading per month, newest first', () => {
		expect(textsOf(html, 'h2')).toEqual(['December 2026', 'November 2026']);
		expect(countOf(html, 'section')).toBe(2);
		expect(countOf(html, 'ol')).toBe(2);
		expect(countOf(html, 'li')).toBe(4);
	});

	it('dates every day with a machine-readable UTC date', () => {
		const datetimes = [...html.matchAll(/<time[^>]*dateTime="([^"]+)"/gi)].map((m) => m[1]);

		expect(datetimes).toEqual(['2026-12-01', '2026-11-28', '2026-11-27', '2026-11-03']);
	});

	it('links each listed mountain to its permalink, with its place', () => {
		const entries = anchorsOf(html).filter(({ href }) => href.startsWith('/mountains/'));

		expect(entries.map(({ href, text }) => [href, text])).toEqual([
			['/mountains/mount-everest', 'Mount EverestChina and Nepal'],
			['/mountains/aconcagua', 'AconcaguaArgentina'],
			['/mountains/aconcagua', 'AconcaguaArgentina']
		]);
	});

	it('keeps an unlisted day neutral, without a link or a name', () => {
		const unlisted =
			/<li[^>]*>(?:(?!<\/li>).)*2026-11-28(?:(?!<\/li>).)*<\/li>/s.exec(html)?.[0] ?? '';

		expect(unlisted).toContain('No longer listed');
		expect(unlisted).not.toContain('<a');
	});

	it('links to the older page by cursor, and not back to the newest one', () => {
		const pager = /<nav[^>]*aria-label="Archive pages"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';

		expect(anchorsOf(pager).map(({ href, text }) => [href, text])).toEqual([
			['/discoveries?before=2026-11-03', 'Older discoveries →']
		]);
		expect(pager).toContain('rel="next"');
	});

	it('leaves no empty element', () => {
		expect(hasEmptyElement(html)).toBe(false);
	});

	it('renders no stage, photograph or map, and its drawings carry no meaning', () => {
		expect(html).not.toMatch(/<canvas|data-stage/);
		for (const [tag] of html.matchAll(/<img[^>]*>/g)) {
			expect(tag).toContain('src="/relief/');
			expect(tag).toContain('alt=""');
		}
	});
});

describe('an older page', () => {
	const html = render({ ...HISTORY, before: '2026-12-02' }, null);

	it('is kept out of search results but stays followable, without a canonical', () => {
		expect(html).toContain('<meta name="robots" content="noindex, follow"/>');
		expect(html).not.toContain('rel="canonical"');
	});

	it('links back to the latest discoveries and on to older ones', () => {
		const pager = /<nav[^>]*aria-label="Archive pages"[\s\S]*?<\/nav>/.exec(html)?.[0] ?? '';

		expect(anchorsOf(pager).map(({ href }) => href)).toEqual([
			'/discoveries',
			'/discoveries?before=2026-11-03'
		]);
	});
});

describe('the oldest page', () => {
	it('offers no pagination when the first page is the whole archive', () => {
		const html = render(newest([discovery('2026-11-28')]));

		expect(html).not.toContain('aria-label="Archive pages"');
	});
});

describe('empty and failed states', () => {
	it('says when nothing has been recorded yet and points to Today', () => {
		const html = render(newest([]));

		expect(textsOf(html, 'h2')).toEqual(['No past discoveries yet']);
		expect(
			anchorsOf(html)
				.filter(({ href }) => href === '/')
				.map(({ text }) => text)
		).toEqual(["See today's mountain"]);
	});

	it('says when a cursor reaches past the oldest day and points to the latest page', () => {
		const html = render({ kind: 'page', page: archivePage([]), before: '2020-01-01' }, null);

		expect(textsOf(html, 'h2')).toEqual(['No earlier discoveries']);
		expect(anchorsOf(html).map(({ href }) => href)).toContain('/discoveries');
	});

	it('announces a failure and retries the same page', () => {
		const html = render({ kind: 'unavailable', before: '2026-11-03' }, null);

		expect(html).toContain('role="alert"');
		expect(textsOf(html, 'h2')).toEqual(["We couldn't load past discoveries"]);
		expect(anchorsOf(html).find(({ text }) => text === 'Try again')?.href).toBe(
			'/discoveries?before=2026-11-03'
		);
	});
});
