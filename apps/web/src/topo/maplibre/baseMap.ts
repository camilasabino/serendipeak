import { LegendControl } from '@maptoolkit/maplibre-legend-control';
import '@maptoolkit/maplibre-legend-control/style.css';
import { LogoControl } from '@maptoolkit/maplibre-logo-control';
import '@maptoolkit/maplibre-logo-control/style.css';
import { Map as MapLibreMap, setWorkerUrl, type ErrorEvent, type MapOptions } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import { SCROLLING_PAGE_QUERY } from '../pageScroll';
import { TOPO_CANVAS_LABEL, TOPO_TWO_FINGER_HINT } from '../topoCopy';
import { NorthIndicator } from './NorthIndicator';
import type { ScaleControl } from './ScaleControl';

// What the mountain's map and the atlas's share: the provider's published map and credits, the flat
// north-up gestures and the corner controls.

// The Maptoolkit Community style. Its terms require the tile, glyph and sprite references to stay
// on Maptoolkit's own endpoints, so the style is loaded as published and never rewritten.
const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';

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
> & { container: HTMLElement };

/** A north-up plan view of the published style: contours read without a compass or tilt. */
export function createFlatMap(options: FlatMapOptions): MapLibreMap {
	setWorkerUrl(WORKER_URL);

	return new MapLibreMap({
		...options,
		style: STYLE_URL,
		dragRotate: false,
		pitchWithRotate: false,
		touchPitch: false,
		maxPitch: 0,
		// Expanded at every width: the provider's terms do not accept a collapsed credit.
		attributionControl: { compact: false, customAttribution: MAPTERHORN_CREDIT },
		locale: {
			'Map.Title': TOPO_CANVAS_LABEL,
			'CooperativeGesturesHandler.MobileHelpText': TOPO_TWO_FINGER_HINT
		}
	});
}

// The legend reads the style's own `maptoolkit:legend` metadata for what is in view. It starts closed
// and costs nothing until opened, since the control defers its updates while collapsed. Its ground is
// the sheet's surface, passed as a variable so the stylesheet owns the colour; names in the map's
// typeface are capped so one long name does not widen the panel.
function createLegendControl(): LegendControl {
	return new LegendControl({
		button: 'icon',
		collapsed: true,
		language: 'en',
		background: 'var(--sp-surface-sheet)',
		maxNameWidth: { fraction: 0.5, px: 150 }
	});
}

/** The bottom corner holding the scale and the legend. */
export type StackCorner = 'bottom-left' | 'bottom-right';

/** Returns a way to move the scale and the legend to the other corner. */
export function addCornerControls(
	map: MapLibreMap,
	scale: ScaleControl,
	corner: StackCorner = 'bottom-left'
): (next: StackCorner) => void {
	let current = corner;
	let legend = createLegendControl();
	// Each corner stacks the control added last on top: the logo and the credit stay at the
	// edge, and the scale and the north arrow sit above them.
	map.addControl(new LogoControl(), 'bottom-left');
	map.addControl(new NorthIndicator(), 'bottom-right');
	map.addControl(scale, current);
	map.addControl(legend, current);

	map.touchZoomRotate.disableRotation();
	map.keyboard.disableRotation();

	return (next) => {
		if (next === current) {
			return;
		}
		current = next;
		map.removeControl(legend);
		map.removeControl(scale);
		legend = createLegendControl();
		map.addControl(scale, current);
		map.addControl(legend, current);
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

/**
 * Ready once the style is in: tiles then fill in as they arrive, the remote terrain taking seconds
 * where it is not cached, instead of a blank loader until the last one lands. Without its style the
 * map has nothing to draw. Once the style is in, a failed tile only leaves a gap: MapLibre requests
 * it again as the reader moves, and the map stays usable.
 */
export function listenForStyle(
	map: MapLibreMap,
	events: { onReady(): void; onFailure(error: unknown): void },
	destroyed: () => boolean
): void {
	let styleLoaded = false;
	map.once('style.load', () => {
		styleLoaded = true;
		if (!destroyed()) events.onReady();
	});
	map.on('error', (event: ErrorEvent) => {
		if (!destroyed() && !styleLoaded) {
			events.onFailure(event.error);
		}
	});
}

/**
 * Where one finger scrolls the page, two move the map. In fullscreen there is no page to scroll, so
 * one finger moves the map there too, and so it does while the reader has asked for that.
 */
export class CooperativeGestures {
	private readonly scrollingPage = matchMedia(SCROLLING_PAGE_QUERY);
	private map: MapLibreMap | undefined;
	private oneFinger = false;

	constructor(private readonly container: HTMLElement) {}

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
