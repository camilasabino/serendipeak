import '@maptoolkit/maplibre-legend-control/style.css';
import { LogoControl } from '@maptoolkit/maplibre-logo-control';
import '@maptoolkit/maplibre-logo-control/style.css';
import { Map as MapLibreMap, setWorkerUrl, type ErrorEvent, type MapOptions } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Locale } from '../../i18n/locales';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import { SCROLLING_PAGE_QUERY } from '../pageScroll';
import { ViewReadiness } from '../ViewReadiness';
import { BASE_MAP_STYLE_URLS } from './baseMapLabels';
import { LegendControl } from './LegendControl';
import { mapLibreStrings, rewordGestureNotice } from './mapWording';
import { NorthIndicator } from './NorthIndicator';
import type { ScaleControl } from './ScaleControl';

// What the mountain's map and the atlas's share: the provider's published map and credits, the flat
// north-up gestures and the corner controls.

// The Maptoolkit Community style (see baseMapLabels.ts). Its terms require the tile, glyph and
// sprite references to stay on Maptoolkit's own endpoints, so a style is loaded as published.

// The style's terrain comes from Mapterhorn, whose tiles carry no credit through the style.
const MAPTERHORN_CREDIT = '<a href="https://mapterhorn.com/attribution">&copy; Mapterhorn</a>';

// MapLibre locates its worker beside its own module through import.meta.url, which the bundler
// rewrites to a build path; this hands it the worker the bundler emitted instead.
const WORKER_URL = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

// The controls MapLibre stacks in the bottom corners: the provider's logo and copyright line, then
// the scale and the north arrow above them.
const CORNER_CONTROLS =
	'.maplibregl-ctrl-bottom-left > .maplibregl-ctrl, .maplibregl-ctrl-bottom-right > .maplibregl-ctrl';

type FlatMapOptions = Pick<
	MapOptions,
	'center' | 'zoom' | 'minZoom' | 'maxZoom' | 'cooperativeGestures'
> & { container: HTMLElement; locale: Locale };

/** A north-up plan view of the published style: contours read without a compass or tilt. */
export function createFlatMap({ locale, ...options }: FlatMapOptions): MapLibreMap {
	setWorkerUrl(WORKER_URL);

	return new MapLibreMap({
		...options,
		style: BASE_MAP_STYLE_URLS[locale],
		dragRotate: false,
		pitchWithRotate: false,
		touchPitch: false,
		maxPitch: 0,
		// Expanded at every width: the provider's terms do not accept a collapsed credit.
		attributionControl: { compact: false, customAttribution: MAPTERHORN_CREDIT },
		locale: mapLibreStrings(locale)
	});
}

// The legend reads the style's own `maptoolkit:legend` metadata for what is in view. It starts closed
// and costs nothing until opened, since the control defers its updates while collapsed. Its ground is
// the sheet's surface, passed as a variable so the stylesheet owns the colour; names in the map's
// typeface are capped so one long name does not widen the panel.
function createLegendControl(locale: Locale): LegendControl {
	return new LegendControl(locale, {
		button: 'icon',
		collapsed: true,
		// The language of the manifest's labels, which others are written over.
		language: 'en',
		background: 'var(--sp-surface-sheet)',
		maxNameWidth: { fraction: 0.5, px: 150 }
	});
}

/** The bottom corner holding the scale and the legend. */
export type StackCorner = 'bottom-left' | 'bottom-right';

export interface CornerStack {
	/** Moves the scale and the legend to the other corner. */
	moveTo(corner: StackCorner): void;
	/** The legend's language; the scale is told by whoever made it. */
	setLocale(locale: Locale): void;
}

export function addCornerControls(
	map: MapLibreMap,
	scale: ScaleControl,
	locale: Locale,
	corner: StackCorner = 'bottom-left'
): CornerStack {
	let current = corner;
	let language = locale;
	let legend = createLegendControl(language);
	// Each corner stacks the control added last on top: the logo and the credit stay at the
	// edge, and the scale and the north arrow sit above them.
	map.addControl(new LogoControl(), 'bottom-left');
	map.addControl(new NorthIndicator(), 'bottom-right');
	map.addControl(scale, current);
	map.addControl(legend, current);

	map.touchZoomRotate.disableRotation();
	map.keyboard.disableRotation();

	return {
		moveTo: (next) => {
			if (next === current) {
				return;
			}
			current = next;
			map.removeControl(legend);
			map.removeControl(scale);
			legend = createLegendControl(language);
			map.addControl(scale, current);
			map.addControl(legend, current);
		},
		setLocale: (next) => {
			language = next;
			legend.setLocale(next);
		}
	};
}

/** What the corner controls cover now, in map pixels. */
export function cornerControlBoxes(map: MapLibreMap): ScreenBox[] {
	const container = map.getContainer();
	const origin = container.getBoundingClientRect();

	return [...container.querySelectorAll(CORNER_CONTROLS)].map((control) =>
		relativeBox(control.getBoundingClientRect(), origin, marginsOf(control))
	);
}

export interface ViewWatch {
	/** The camera was sent to another place, whose view is then reported in its own right. */
	moved(): void;
	dispose(): void;
}

// A coarse grid is enough to tell a drawn map from a bare ground with a patch or two on it. Cells
// are left large because open land far out is bare background, with nothing of its own to paint.
const VIEW_GRID = 3;

/**
 * Reports ready once the view is drawn, not once the style is in: until its tiles arrive the style
 * paints only a pale ground. Reports failure where there is no base map to show: no style, or no
 * essential cartography by the time it is given up on. Once the view has been reported, a failed
 * tile only leaves a gap: MapLibre requests it again as the reader moves, and the map stays usable.
 */
export function watchView(
	map: MapLibreMap,
	events: { onReady(): void; onFailure(error: unknown): void },
	destroyed: () => boolean
): ViewWatch {
	let styleArrived = false;
	// The vector tiles carry the land, water, contours, paths and names; the background is a bare
	// ground, and the rasters and terrain only shade what the vectors draw.
	let essentialSources: string[] = [];
	let essentialLayers: string[] = [];
	let essentialsFailed = false;
	const readiness = new ViewReadiness(
		{
			styleArrived: () => styleArrived,
			everythingSettled: () => styleArrived && map.loaded(),
			// A failed tile or TileJSON counts as loaded here, so failures are heard apart.
			essentialsSettled: () =>
				styleArrived && essentialSources.every((id) => map.isSourceLoaded(id)),
			essentialsFailed: () => essentialsFailed,
			baseMapPainted: () => paintsEnoughOfView(map, essentialLayers),
			hidden: () => document.hidden,
			onFrame: (listener) => {
				map.on('render', listener);
				return () => map.off('render', listener);
			},
			requestFrame: () => map.triggerRepaint()
		},
		{
			onDrawn: () => {
				if (!destroyed()) events.onReady();
			},
			// Deferred past the frame that concluded it: the answer to a failure is to remove the map,
			// which MapLibre does not survive from inside its own render.
			onUnavailable: () => {
				queueMicrotask(() => {
					if (!destroyed()) events.onFailure(new Error('The base map did not arrive.'));
				});
			}
		}
	);
	map.once('style.load', () => {
		styleArrived = true;
		const { sources, layers } = map.getStyle();
		essentialSources = Object.keys(sources).filter((id) => sources[id]!.type === 'vector');
		essentialLayers = layers
			.filter((layer) => 'source' in layer && essentialSources.includes(layer.source as string))
			.map((layer) => layer.id);
		if (!destroyed()) map.triggerRepaint();
	});
	map.on('error', (event: ErrorEvent & { sourceId?: string }) => {
		if (destroyed()) {
			return;
		}
		if (!styleArrived) {
			readiness.cancel();
			events.onFailure(event.error);
			return;
		}
		if (event.sourceId !== undefined && essentialSources.includes(event.sourceId)) {
			essentialsFailed = true;
			// A failed request draws nothing, so no frame would otherwise follow it.
			map.triggerRepaint();
		}
	});
	readiness.watch();

	return {
		moved: () => {
			if (!destroyed()) readiness.moved();
		},
		dispose: () => readiness.cancel()
	};
}

function paintsEnoughOfView(map: MapLibreMap, layers: string[]): boolean {
	if (layers.length === 0) {
		return false;
	}
	const { width, height } = sizeOf(map.getContainer());
	let painted = 0;
	for (let column = 0; column < VIEW_GRID; column += 1) {
		for (let row = 0; row < VIEW_GRID; row += 1) {
			const features = map.queryRenderedFeatures(
				[
					[(column * width) / VIEW_GRID, (row * height) / VIEW_GRID],
					[((column + 1) * width) / VIEW_GRID, ((row + 1) * height) / VIEW_GRID]
				],
				{ layers }
			);
			if (features.length > 0) painted += 1;
		}
	}

	return painted * 2 >= VIEW_GRID * VIEW_GRID;
}

/**
 * Where one finger scrolls the page, two move the map. In fullscreen there is no page to scroll, so
 * one finger moves the map there too, and so it does while the reader has asked for that.
 */
export class CooperativeGestures {
	private readonly scrollingPage = matchMedia(SCROLLING_PAGE_QUERY);
	private map: MapLibreMap | undefined;
	private oneFinger = false;

	constructor(
		private readonly container: HTMLElement,
		private locale: Locale
	) {}

	/** The language of a notice MapLibre draws from here on; it only knows the one it began with. */
	setLocale(locale: Locale): void {
		this.locale = locale;
	}

	/** Whether the map should ask for two fingers now. */
	wanted(): boolean {
		return (
			this.scrollingPage.matches &&
			!this.oneFinger &&
			!document.fullscreenElement?.contains(this.container)
		);
	}

	follow(map: MapLibreMap): void {
		this.map = map;
		this.scrollingPage.addEventListener('change', this.apply);
		document.addEventListener('fullscreenchange', this.apply);
	}

	setOneFinger(enabled: boolean): void {
		if (this.oneFinger !== enabled) {
			this.oneFinger = enabled;
			this.apply();
		}
	}

	dispose(): void {
		this.scrollingPage.removeEventListener('change', this.apply);
		document.removeEventListener('fullscreenchange', this.apply);
		this.map = undefined;
	}

	// Arrow property: added and removed as a detached listener.
	private readonly apply = (): void => {
		if (this.wanted()) {
			this.map?.cooperativeGestures.enable();
			rewordGestureNotice(this.container, this.locale);
		} else {
			this.map?.cooperativeGestures.disable();
		}
	};
}

interface Margins {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

// MapLibre spaces its corner controls with margins, and the scale's chip is drawn in its own.
function marginsOf(control: Element): Margins {
	const style = getComputedStyle(control);

	return {
		left: Number.parseFloat(style.marginLeft) || 0,
		top: Number.parseFloat(style.marginTop) || 0,
		right: Number.parseFloat(style.marginRight) || 0,
		bottom: Number.parseFloat(style.marginBottom) || 0
	};
}

function relativeBox(rect: DOMRect, origin: DOMRect, margins: Margins): ScreenBox {
	return {
		left: rect.left - margins.left - origin.left,
		top: rect.top - margins.top - origin.top,
		right: rect.right + margins.right - origin.left,
		bottom: rect.bottom + margins.bottom - origin.top
	};
}

export function sizeOf(element: HTMLElement): { width: number; height: number } {
	return { width: element.clientWidth, height: element.clientHeight };
}
