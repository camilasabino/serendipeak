import type { ErrorEvent, Map as MapLibreMap, TransformStyleFunction } from 'maplibre-gl';
import type { Catalog } from '../../i18n/catalog';
import type { Locale } from '../../i18n/locales';

type Style = Parameters<TransformStyleFunction>[1];

/**
 * The provider's own style files, one per label language. They differ only in which name property
 * their symbol layers read (`name_en` or `name_es`, falling back to the local `name`), so a place
 * the provider has no Spanish name for keeps its local one. Their terms require the style to be used
 * as published, and each is.
 */
export const BASE_MAP_STYLE_URLS: Catalog<string> = {
	en: 'https://styles.maptoolkit.org/hiking-en.json',
	es: 'https://styles.maptoolkit.org/hiking-es.json'
};

/**
 * The incoming style with what the app drew over the current one: the layers and sources the
 * provider's style does not have, each kept right after the layer it followed, so one that was
 * placed beneath the labels stays beneath them.
 */
export const keepAppLayers: TransformStyleFunction = (previous, next) => {
	if (previous === undefined) {
		return next;
	}
	const provided = new Set(next.layers.map(({ id }) => id));
	const layers = [...next.layers];
	previous.layers.forEach((layer, index) => {
		if (provided.has(layer.id)) {
			return;
		}
		let after = -1;
		for (let before = index - 1; before >= 0 && after === -1; before -= 1) {
			const id = previous.layers[before]!.id;
			after = layers.findIndex((candidate) => candidate.id === id);
		}
		layers.splice(after + 1, 0, layer);
	});
	const sources: Style['sources'] = { ...next.sources };
	for (const [id, source] of Object.entries(previous.sources)) {
		sources[id] ??= source;
	}

	return { ...next, sources, layers };
};

/**
 * The language of the base map's place names, kept in step with the page's. The map is created
 * with the style of its language; a change swaps the style by difference, which only rewrites the
 * label expressions: the map, its camera, the tiles it has and everything the app drew stay.
 */
export class BaseMapLabels {
	private requested: Locale | undefined;

	constructor(
		private readonly map: MapLibreMap,
		locale: Locale
	) {
		this.requested = locale;
		// A style that cannot be fetched leaves the previous labels in place and reports an error with
		// no source; forgetting the request lets the next change of language ask again.
		map.on('error', (event: ErrorEvent & { sourceId?: string }) => {
			if (event.sourceId === undefined) {
				this.requested = undefined;
			}
		});
	}

	setLocale(locale: Locale): void {
		if (locale === this.requested) {
			return;
		}
		this.requested = locale;
		this.map.setStyle(BASE_MAP_STYLE_URLS[locale], { diff: true, transformStyle: keepAppLayers });
	}
}
