import type { Map as MapLibreMap } from 'maplibre-gl';
import { describe, expect, it, vi } from 'vitest';
import { BASE_MAP_STYLE_URLS, BaseMapLabels, keepAppLayers } from './baseMapLabels';

type Style = Parameters<typeof keepAppLayers>[1];

const background = { id: 'background', type: 'background' } as const;
const label = { id: 'place-label', type: 'symbol', source: 'mtk' } as const;
const road = { id: 'road', type: 'line', source: 'mtk' } as const;
const overlay = { id: 'measurement-line', type: 'line', source: 'measurement' } as const;
const beneathLabels = { id: 'preview-line', type: 'line', source: 'preview' } as const;

function style(layers: Style['layers'], sources: Style['sources'] = {}): Style {
	return { version: 8, sources: { mtk: { type: 'vector', url: 'tiles' }, ...sources }, layers };
}

describe('base map style URLs', () => {
	it('names a published style for each language, in that language', () => {
		expect(BASE_MAP_STYLE_URLS.en).toBe('https://styles.maptoolkit.org/hiking-en.json');
		expect(BASE_MAP_STYLE_URLS.es).toBe('https://styles.maptoolkit.org/hiking-es.json');
	});
});

describe('keepAppLayers', () => {
	it('returns the incoming style when there is nothing to carry over', () => {
		const next = style([background, road, label]);

		expect(keepAppLayers(undefined, next)).toBe(next);
		expect(keepAppLayers(style([background, road, label]), next)).toEqual(next);
	});

	it("carries the app's layers and sources over, each after the layer it followed", () => {
		const previous = style([background, road, beneathLabels, label, overlay], {
			preview: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
			measurement: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } }
		});
		const next = style([{ ...background }, { ...road }, { ...label }]);

		const result = keepAppLayers(previous, next);

		expect(result.layers.map(({ id }) => id)).toEqual([
			'background',
			'road',
			'preview-line',
			'place-label',
			'measurement-line'
		]);
		expect(Object.keys(result.sources)).toEqual(['mtk', 'preview', 'measurement']);
	});

	it("takes the provider's version of every layer and source it has", () => {
		const incoming = {
			...label,
			layout: { 'text-field': ['coalesce', ['get', 'name_es'], ['get', 'name']] }
		} as Style['layers'][number];
		const previous = style([road, label, overlay], { measurement: { type: 'geojson', data: {} } });
		const next = style([road, incoming]);

		const result = keepAppLayers(previous, next);

		expect(result.layers).toContain(incoming);
		expect(result.layers).not.toContain(label);
		expect(result.sources['mtk']).toBe(next.sources['mtk']);
	});

	it('keeps a carried layer at the start when nothing precedes it', () => {
		const result = keepAppLayers(style([overlay, road]), style([road]));

		expect(result.layers.map(({ id }) => id)).toEqual(['measurement-line', 'road']);
	});
});

describe('BaseMapLabels', () => {
	function labelsOf(locale: 'en' | 'es') {
		const setStyle = vi.fn();
		let fail: (event: { sourceId?: string }) => void = () => undefined;
		const on = vi.fn((_type: string, listener: typeof fail) => {
			fail = listener;
		});
		const map = { setStyle, on } as unknown as MapLibreMap;

		return {
			labels: new BaseMapLabels(map, locale),
			setStyle,
			fail: (event: { sourceId?: string }) => fail(event)
		};
	}

	it('swaps the style by difference when the language changes', () => {
		const { labels, setStyle } = labelsOf('en');

		labels.setLocale('es');

		expect(setStyle).toHaveBeenCalledExactlyOnceWith(BASE_MAP_STYLE_URLS.es, {
			diff: true,
			transformStyle: keepAppLayers
		});
	});

	it('does nothing for the language the map already has', () => {
		const { labels, setStyle } = labelsOf('es');

		labels.setLocale('es');

		expect(setStyle).not.toHaveBeenCalled();
	});

	it('follows each change and not a repeat of it', () => {
		const { labels, setStyle } = labelsOf('en');

		labels.setLocale('es');
		labels.setLocale('es');
		labels.setLocale('en');

		expect(setStyle.mock.calls.map(([url]) => url)).toEqual([
			BASE_MAP_STYLE_URLS.es,
			BASE_MAP_STYLE_URLS.en
		]);
	});

	it('asks again after a style failed to arrive, and not after a tile did', () => {
		const { labels, setStyle, fail } = labelsOf('en');

		labels.setLocale('es');
		fail({ sourceId: 'mtk-contours' });
		labels.setLocale('es');
		expect(setStyle).toHaveBeenCalledTimes(1);

		fail({});
		labels.setLocale('es');
		expect(setStyle).toHaveBeenCalledTimes(2);
	});
});
