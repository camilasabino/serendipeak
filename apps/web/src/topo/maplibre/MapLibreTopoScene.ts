import { LegendControl } from '@maptoolkit/maplibre-legend-control';
import '@maptoolkit/maplibre-legend-control/style.css';
import { LogoControl } from '@maptoolkit/maplibre-logo-control';
import '@maptoolkit/maplibre-logo-control/style.css';
import { LngLat, Map as MapLibreMap, Marker, setWorkerUrl, type ErrorEvent } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { Coordinates } from '../../api/contract';
import type { NearbyMountain } from '../../nearby/findNearbyMountains';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import type { UnitSystem } from '../../units/unitSystem';
import {
	easesTo,
	restorationAfterResize,
	type CameraIntent,
	type CameraTarget
} from '../cameraIntent';
import type { LngLat as MapPosition, MeasurementDrawing } from '../measurement';
import { MAP_ZOOM_MAX, MAP_ZOOM_MIN, summitZoom } from '../summitView';
import {
	selectSurroundings,
	unwrapLongitude,
	type FitBounds,
	type SurroundingsFraming
} from '../surroundings';
import { SCROLLING_PAGE_QUERY } from '../pageScroll';
import { summitMarkerLabel, TOPO_CANVAS_LABEL, TOPO_TWO_FINGER_HINT } from '../topoCopy';
import { scaleMaxWidthPx } from '../topoScale';
import {
	sameTopoPlace,
	type CreateTopoMapScene,
	type MapPoint,
	type TopoMapScene,
	type TopoSceneEvents,
	type TopoSummit,
	type TopoZoomDirection
} from '../TopoMapScene';
import { InspectionLayer } from './InspectionLayer';
import { MapContextMenuTrigger } from './MapContextMenuTrigger';
import { MapPicker } from './MapPicker';
import { MeasurementLayer } from './MeasurementLayer';
import { NorthIndicator } from './NorthIndicator';
import { ScaleControl } from './ScaleControl';
import styles from './SummitMarker.module.css';

// The Maptoolkit Community style. Its terms require the tile, glyph and sprite references to stay
// on Maptoolkit's own endpoints, so the style is loaded as published and never rewritten.
const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';

// The style's terrain comes from Mapterhorn, whose tiles carry no credit through the style.
const MAPTERHORN_CREDIT = '<a href="https://mapterhorn.com/attribution">&copy; Mapterhorn</a>';

// MapLibre locates its worker beside its own module through import.meta.url, which the bundler
// rewrites to a build path; this hands it the worker the bundler emitted instead.
const WORKER_URL = new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).href;

// Where one finger scrolls the page, two move the map. In fullscreen there is no page to scroll, so
// one finger moves the map there too, and so it does while the reader has asked for that.

// The controls MapLibre stacks in the bottom corners: the provider's logo and copyright line, then
// the scale and the north arrow above them.
const CORNER_CONTROLS =
	'.maplibregl-ctrl-bottom-left > .maplibregl-ctrl, .maplibregl-ctrl-bottom-right > .maplibregl-ctrl';

const ZOOM_STEP = 1;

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

interface SummitElement {
	root: HTMLElement;
	name: HTMLElement;
	elevation: HTMLElement;
}

function element(tag: string, className: string | undefined): HTMLElement {
	const created = document.createElement(tag);
	created.className = className ?? '';
	return created;
}

// Built with textContent only: a mountain's name never reaches the DOM as markup.
function summitElement(): SummitElement {
	const root = element('div', styles.summit);
	root.setAttribute('role', 'img');
	const pill = element('span', styles.pill);
	pill.setAttribute('aria-hidden', 'true');
	const name = element('span', styles.name);
	const elevation = element('span', styles.elevation);
	pill.append(name, elevation);
	root.append(pill);

	return { root, name, elevation };
}

function labelSummit(marker: SummitElement, summit: TopoSummit): void {
	marker.root.setAttribute('aria-label', summitMarkerLabel(summit.name, summit.elevationText));
	marker.name.textContent = summit.name;
	marker.elevation.textContent = summit.elevationText;
}

class MapLibreTopoScene implements TopoMapScene {
	private readonly map: MapLibreMap;
	private readonly marker: Marker;
	private readonly scale: ScaleControl;
	private readonly measurement: MeasurementLayer;
	private readonly inspection: InspectionLayer;
	private readonly picker: MapPicker;
	private readonly contextMenu: MapContextMenuTrigger;
	private readonly markerElement = summitElement();
	private readonly scrollingPage: MediaQueryList;
	private readonly events: TopoSceneEvents;
	private summit: TopoSummit;
	private neighbours: readonly NearbyMountain[] = [];
	private summitShown = true;
	private oneFinger = false;
	private destroyed = false;
	// Until the reader moves the map, it keeps the view they last asked for, the summit's or the
	// summit with its surroundings, for whatever size the stage takes: the container can still be
	// unstyled when the map is built, and phones rotate.
	private intent: CameraIntent = 'summit';
	// The surroundings depend on the summit, the neighbours and the map's size alone, so one answer
	// serves every view change until one of them changes.
	private framing: { key: string; value: SurroundingsFraming | undefined } | undefined;

	constructor(
		container: HTMLElement,
		summit: TopoSummit,
		unitSystem: UnitSystem,
		events: TopoSceneEvents
	) {
		this.summit = summit;
		this.events = events;
		this.scrollingPage = matchMedia(SCROLLING_PAGE_QUERY);
		this.map = new MapLibreMap({
			container,
			style: STYLE_URL,
			center: [summit.longitude, summit.latitude],
			zoom: summitZoom(summit.latitude, sizeOf(container)),
			minZoom: MAP_ZOOM_MIN,
			maxZoom: MAP_ZOOM_MAX,
			// A north-up plan view: contours read without a compass, and no tilt hides the ground.
			dragRotate: false,
			pitchWithRotate: false,
			touchPitch: false,
			maxPitch: 0,
			cooperativeGestures: this.cooperative(container),
			// Expanded at every width: the provider's terms do not accept a collapsed credit.
			attributionControl: { compact: false, customAttribution: MAPTERHORN_CREDIT },
			locale: {
				'Map.Title': TOPO_CANVAS_LABEL,
				'CooperativeGesturesHandler.MobileHelpText': TOPO_TWO_FINGER_HINT
			}
		});
		this.scale = new ScaleControl(unitSystem, scaleMaxWidthPx(container.clientWidth));
		// Each corner stacks the control added last on top: the logo and the credit stay at the
		// edge, and the scale and the north arrow sit above them.
		this.map.addControl(new LogoControl(), 'bottom-left');
		this.map.addControl(this.scale, 'bottom-left');
		this.map.addControl(createLegendControl(), 'bottom-left');
		this.map.addControl(new NorthIndicator(), 'bottom-right');

		this.map.touchZoomRotate.disableRotation();
		this.map.keyboard.disableRotation();

		labelSummit(this.markerElement, summit);
		this.marker = new Marker({ element: this.markerElement.root, anchor: 'center' })
			.setLngLat([summit.longitude, summit.latitude])
			.addTo(this.map);

		const reserved = () => this.occupied();
		this.measurement = new MeasurementLayer(this.map, reserved);
		this.inspection = new InspectionLayer(this.map);
		this.picker = new MapPicker(this.map, (place) => events.onPick(place), reserved);
		this.contextMenu = new MapContextMenuTrigger(
			this.map,
			(place, at) => events.onContextMenu(place, at),
			reserved
		);

		this.listen(events);
		this.scrollingPage.addEventListener('change', this.onGestureContextChange);
		document.addEventListener('fullscreenchange', this.onGestureContextChange);
	}

	setSummit(summit: TopoSummit): void {
		if (this.destroyed) {
			return;
		}
		const moved = !sameTopoPlace(this.summit, summit);
		this.summit = summit;
		labelSummit(this.markerElement, summit);
		this.marker.setLngLat([summit.longitude, summit.latitude]);
		if (moved) {
			// Another mountain: its own opening view at once, since easing across the world would
			// show places the reader never asked for.
			this.map.stop();
			this.intent = 'summit';
			this.framing = undefined;
			this.map.jumpTo(this.summitView());
		}
		this.events.onViewChange();
	}

	setSummitShown(shown: boolean): void {
		if (this.destroyed || this.summitShown === shown) {
			return;
		}
		this.summitShown = shown;
		if (shown) {
			this.marker.addTo(this.map);
		} else {
			this.marker.remove();
		}
		this.events.onViewChange();
	}

	setUnitSystem(system: UnitSystem): void {
		if (this.destroyed) {
			return;
		}
		this.scale.setUnitSystem(system);
		this.events.onViewChange();
	}

	// A place across the antimeridian is projected at the copy of the world the map shows, so it lies
	// beside the centre instead of a world away.
	project(latitude: number, longitude: number): MapPoint {
		const { x, y } = this.map.project([
			unwrapLongitude(longitude, this.map.getCenter().lng),
			latitude
		]);

		return { x, y };
	}

	size(): { width: number; height: number } {
		return sizeOf(this.map.getContainer());
	}

	occupied(): readonly ScreenBox[] {
		if (this.destroyed) {
			return [];
		}
		const container = this.map.getContainer();
		const origin = container.getBoundingClientRect();
		const boxes = [...container.querySelectorAll(CORNER_CONTROLS)].map((control) =>
			relativeBox(control.getBoundingClientRect(), origin, marginsOf(control))
		);
		if (this.summitShown) {
			boxes.push(...this.summitBoxes());
		}

		return boxes;
	}

	setOneFingerPan(enabled: boolean): void {
		if (this.destroyed || this.oneFinger === enabled) {
			return;
		}
		this.oneFinger = enabled;
		this.onGestureContextChange();
	}

	setNeighbours(neighbours: readonly NearbyMountain[]): void {
		if (this.destroyed) {
			return;
		}
		this.neighbours = neighbours;
		this.framing = undefined;
		this.events.onViewChange();
	}

	canViewSurroundings(): boolean {
		return !this.destroyed && this.surroundings() !== undefined;
	}

	viewSurroundings(): void {
		const framing = this.destroyed ? undefined : this.surroundings();
		if (!framing) {
			return;
		}
		this.moveTo(framing);
		this.intent = 'surroundings';
	}

	returnToSummit(): void {
		if (this.destroyed) {
			return;
		}
		this.map.easeTo(this.summitView());
		this.intent = 'summit';
	}

	showMeasurement(drawing: MeasurementDrawing | undefined): void {
		if (!this.destroyed) {
			this.measurement.show(drawing);
		}
	}

	showInspection(place: MapPosition | undefined): void {
		if (!this.destroyed) {
			this.inspection.show(place);
		}
	}

	setPicking(enabled: boolean): void {
		if (!this.destroyed) {
			this.picker.setEnabled(enabled);
			this.measurement.setPicking(enabled);
		}
	}

	center(): Coordinates {
		const { lat, lng } = this.map.getCenter();

		return { latitude: lat, longitude: lng };
	}

	zoom(direction: TopoZoomDirection): void {
		if (this.destroyed) {
			return;
		}
		const step = direction === 'in' ? ZOOM_STEP : -ZOOM_STEP;
		this.intent = 'free';
		this.map.easeTo({ zoom: this.map.getZoom() + step });
	}

	destroy(): void {
		if (this.destroyed) {
			return;
		}
		this.destroyed = true;
		this.scrollingPage.removeEventListener('change', this.onGestureContextChange);
		document.removeEventListener('fullscreenchange', this.onGestureContextChange);
		this.picker.dispose();
		this.contextMenu.dispose();
		this.measurement.dispose();
		this.inspection.dispose();
		this.marker.remove();
		this.map.remove();
	}

	private summitView(): CameraView {
		return facingNorth(this.summitTarget());
	}

	private summitTarget(): CameraTarget {
		const { latitude, longitude } = this.summit;

		return {
			center: [longitude, latitude],
			zoom: summitZoom(latitude, sizeOf(this.map.getContainer()))
		};
	}

	private surroundings(): SurroundingsFraming | undefined {
		const size = sizeOf(this.map.getContainer());
		const key = `${size.width}x${size.height}`;
		if (this.framing?.key !== key) {
			this.framing = {
				key,
				value: selectSurroundings(this.summit, this.neighbours, size, this.fit)
			};
		}

		return this.framing.value;
	}

	// MapLibre fits the bounds on its own projection. Its padding is added to the map's, which this
	// map never sets, so the answer does not depend on where the reader has moved it.
	private readonly fit: FitBounds = (bounds, padding) => {
		const camera = this.map.cameraForBounds(
			[
				[bounds.west, bounds.south],
				[bounds.east, bounds.north]
			],
			{ padding, bearing: 0, maxZoom: MAP_ZOOM_MAX }
		);
		if (camera?.center === undefined || camera.zoom === undefined) {
			return undefined;
		}
		const { lng, lat } = LngLat.convert(camera.center);

		return { center: [lng, lat], zoom: camera.zoom };
	};

	// Eased from a nearby view, jumped from one the reader moved far away: easing across the
	// distance would sweep tiles of places they never asked for past the screen. Easing is cut to
	// nothing by MapLibre itself when the reader prefers reduced motion.
	private moveTo(target: CameraTarget): void {
		const view = facingNorth(target);
		const size = sizeOf(this.map.getContainer());
		const { x, y } = this.project(target.center[1], target.center[0]);

		if (easesTo(Math.hypot(x - size.width / 2, y - size.height / 2), size)) {
			this.map.easeTo(view);
		} else {
			this.map.jumpTo(view);
		}
	}

	// Placed from the summit's projection rather than from where the marker's element was last put,
	// which MapLibre updates in its own move listener, possibly after the view change is heard. Only
	// the pill's offset from the disc is measured, and both move together.
	private summitBoxes(): ScreenBox[] {
		const { root } = this.markerElement;
		const pill = root.firstElementChild;
		const { x, y } = this.project(this.summit.latitude, this.summit.longitude);
		const discRect = root.getBoundingClientRect();
		const halfWidth = discRect.width / 2;
		const halfHeight = discRect.height / 2;
		const disc = {
			left: x - halfWidth,
			top: y - halfHeight,
			right: x + halfWidth,
			bottom: y + halfHeight
		};
		if (!(pill instanceof HTMLElement)) {
			return [disc];
		}
		const pillRect = pill.getBoundingClientRect();
		const left = disc.left + pillRect.left - discRect.left;
		const top = disc.top + pillRect.top - discRect.top;

		return [disc, { left, top, right: left + pillRect.width, bottom: top + pillRect.height }];
	}

	private cooperative(container: HTMLElement): boolean {
		return (
			this.scrollingPage.matches &&
			!this.oneFinger &&
			!document.fullscreenElement?.contains(container)
		);
	}

	private listen(events: TopoSceneEvents): void {
		this.map.on('resize', () => {
			this.scale.setMaxWidth(scaleMaxWidthPx(this.map.getContainer().clientWidth));
			this.framing = undefined;
			const { intent, target } = restorationAfterResize(this.intent, {
				summit: this.summitTarget(),
				surroundings: this.intent === 'surroundings' ? this.surroundings() : undefined
			});
			this.intent = intent;
			if (target) this.map.jumpTo(facingNorth(target));
			events.onViewChange();
		});
		this.map.on('move', () => events.onViewChange());
		// Only the reader's own gestures carry an original event; the buttons' easing does not.
		this.map.on('movestart', (event) => {
			if (event.originalEvent) this.intent = 'free';
		});

		// Ready once the style is in: tiles then fill in as they arrive, the remote terrain taking
		// seconds where it is not cached, instead of a blank loader until the last one lands.
		let styleLoaded = false;
		this.map.once('style.load', () => {
			styleLoaded = true;
			if (!this.destroyed) events.onReady();
		});
		// Without its style the map has nothing to draw. Once the style is in, a failed tile only
		// leaves a gap: MapLibre requests it again as the reader moves, and the map stays usable.
		this.map.on('error', (event: ErrorEvent) => {
			if (!this.destroyed && !styleLoaded) {
				events.onFailure(event.error);
			}
		});
	}

	// Arrow property: added and removed as a detached listener.
	private readonly onGestureContextChange = (): void => {
		if (this.cooperative(this.map.getContainer())) {
			this.map.cooperativeGestures.enable();
		} else {
			this.map.cooperativeGestures.disable();
		}
	};
}

interface CameraView extends CameraTarget {
	bearing: 0;
	pitch: 0;
}

// A north-up plan view, whatever the camera was before.
function facingNorth({ center, zoom }: CameraTarget): CameraView {
	return { center, zoom, bearing: 0, pitch: 0 };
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

function sizeOf(element: HTMLElement): { width: number; height: number } {
	return { width: element.clientWidth, height: element.clientHeight };
}

export const createMapLibreTopoScene: CreateTopoMapScene = async ({
	container,
	summit,
	unitSystem,
	events,
	signal
}) => {
	signal.throwIfAborted();
	setWorkerUrl(WORKER_URL);

	return new MapLibreTopoScene(container, summit, unitSystem, events);
};
