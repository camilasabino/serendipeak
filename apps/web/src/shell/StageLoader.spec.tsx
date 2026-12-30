import { readFileSync } from 'node:fs';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { StageLoader } from './StageLoader';
import { StageMountainProvider } from './StageMountainContext';
import { LEAVING_MS } from './usePresence';

function render(props: Partial<ComponentProps<typeof StageLoader>> = {}, slug?: string): string {
	return renderToStaticMarkup(
		<StageMountainProvider value={slug === undefined ? undefined : { slug }}>
			<StageLoader loading label="Preparing..." view="terrain" {...props} />
		</StageMountainProvider>
	);
}

function drawings(html: string): string[] {
	return [...html.matchAll(/ src="([^"]*)"/g)].map(([, src]) => src!);
}

function subjects(html: string): string[] {
	return [...html.matchAll(/data-subject="([^"]*)"/g)].map(([, subject]) => subject!);
}

function lazy(html: string): string[] {
	return drawings((html.match(/<img[^>]*loading="lazy"[^>]*>/g) ?? []).join(''));
}

describe('StageLoader', () => {
	it('announces what the stage is preparing, whether or not it is written', () => {
		expect(render()).toMatch(/<div role="status"><div.*<p[^>]*>Preparing\.\.\.<\/p>/);
		expect(render()).not.toContain('data-captioned');
		expect(render({ captioned: true })).toContain('data-captioned=""');
	});

	it('keeps its live region, empty, once there is something to show', () => {
		expect(render({ loading: false })).toBe('<div role="status"></div>');
	});

	it('draws one mountain for both views, to which a map adds its contour lines', () => {
		for (const view of ['terrain', 'topo'] as const) {
			expect(subjects(render({ view }, 'k2'))).toEqual(['mountain']);
			expect(drawings(render({ view }, 'k2'))).toEqual([
				'/relief/v1/plan/k2.avif',
				'/relief/v1/contours/k2.svg'
			]);
			expect(render({ view }, 'k2')).toContain(`data-view="${view}"`);
		}
	});

	it.each([
		['there is no mountain', undefined],
		['nobody has drawn the mountain', 'not-drawn-yet']
	])('draws the planet as each view has it where %s', (_name, slug) => {
		expect(subjects(render({}, slug))).toEqual(['globe', 'sheet']);
		expect(drawings(render({}, slug))).toEqual([
			'/relief/v1/planet/globe.avif',
			'/relief/v1/planet/sheet.avif',
			'/relief/v1/planet/contours.svg'
		]);
	});

	it('fetches only what the view shows', () => {
		expect(lazy(render({}, 'k2'))).toEqual(['/relief/v1/contours/k2.svg']);
		expect(lazy(render({ view: 'topo' }, 'k2'))).toEqual([]);
		expect(lazy(render())).toEqual([
			'/relief/v1/planet/sheet.avif',
			'/relief/v1/planet/contours.svg'
		]);
		expect(lazy(render({ view: 'topo' }))).toEqual(['/relief/v1/planet/globe.avif']);
	});

	it('is there at once with the page, with nothing to fade in over', () => {
		expect(render()).not.toContain('data-arriving');
	});

	it('leaves the page when its fade is over', () => {
		const tokens = readFileSync(new URL('./tokens.css', import.meta.url), 'utf8');

		expect(tokens).toContain(`--sp-duration-back: ${LEAVING_MS}ms;`);
	});
});
