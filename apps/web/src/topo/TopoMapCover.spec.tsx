import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { textsOf } from '../mountain-page/test-support/markup';
import { StageLoader } from '../shell/StageLoader';
import { TopoMapCover } from './TopoMapCover';
import { TopoMapLoading } from './TopoMapLoading';

function insideLoader(html: string): string {
	return html.slice(html.indexOf('<svg'), html.indexOf('</p></div>', html.indexOf('<svg')));
}

describe('TopoMapCover', () => {
	it('covers the map with the stage loader from before there is any map', () => {
		const html = renderToStaticMarkup(<TopoMapCover>{() => null}</TopoMapCover>);

		expect(html).toContain('<div role="status"><div');
		expect(textsOf(html, 'p')).toEqual(['SerendiPeak', 'Loading the topographic map...']);
		// The same loader as the 3D stage's, but for the class that raises it over the map.
		expect(insideLoader(html)).toBe(
			insideLoader(renderToStaticMarkup(<StageLoader label="Loading the topographic map..." />))
		);
	});

	it('follows the map, so the loader is drawn over it', () => {
		const html = renderToStaticMarkup(<TopoMapCover>{() => <p>map</p>}</TopoMapCover>);

		expect(html.indexOf('<p>map</p>')).toBeLessThan(html.indexOf('role="status"'));
	});

	it('adds no second loader while the map code is fetched', () => {
		expect(renderToStaticMarkup(<TopoMapLoading />)).toBe('');
	});

	it('leaves a failed chunk to the boundary, which takes the cover away with the map', () => {
		expect(() => renderToStaticMarkup(<TopoMapLoading error={new Error('offline')} />)).toThrow(
			'The topographic map code failed to load.'
		);
	});
});
