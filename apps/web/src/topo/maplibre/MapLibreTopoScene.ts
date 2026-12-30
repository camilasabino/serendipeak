import { LngLat, Map as MapLibreMap, Marker } from 'maplibre-gl';
import type { Coordinates } from '../../api/contract';
import type { Locale } from '../../i18n/locales';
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
import { TOPO_COPY } from '../topoCopy';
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
import {
	addCornerControls,
	type CornerStack,
	CooperativeGestures,
	cornerControlBoxes,
	createFlatMap,
	sizeOf,
	watchView,
	type ViewWatch
} from './baseMap';
import { BaseMapLabels } from './baseMapLabels';
import { summitMarkElement } from '../../stage/globe/summitMark';
import { runsUnder, stageBoxes, watchPanels } from '../../stage/stageBoxes';
import { InspectionLayer } from './InspectionLayer';
import { MapContextMenuTrigger } from './MapContextMenuTrigger';
import { rewordMap } from './mapWording';
import { MapPicker } from './MapPicker';
import { MeasurementLayer } from './MeasurementLayer';
import { ScaleControl } from './ScaleControl';
import styles from './SummitMarker.module.css';

const ZOOM_STEP = 1;

interface SummitElement {
	root: HTMLElement;
	pill: HTMLElement;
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
	root.dataset.summitSign = '';
	root.setAttribute('role', 'img');
	const pill = element('span', styles.pill);
	pill.dataset.summitSign = '';
	pill.setAttribute('aria-hidden', 'true');
	const name = element('span', styles.name);
	const elevation = element('span', styles.elevation);
	pill.append(name, elevation);
	root.append(pill, summitMarkElement());

	return { root, pill, name, elevation };
}

function labelSummit(marker: SummitElement, summit: TopoSummit, locale: Locale): void {
	marker.root.setAttribute(
		'aria-label',
		TOPO_COPY[locale].summitMarkerLabel(summit.name, summit.elevationText)
	);
	marker.name.textContent = summit.name;
	marker.elevation.textContent = summit.elevationText;
}

class MapLibreTopoScene implements TopoMapScene {
	private readonly map: MapLibreMap;
	private readonly marker: Marker;
	private readonly scale: ScaleControl;
	private readonly stack: CornerStack;
	private readonly measurement: MeasurementLayer;
	private readonly inspection: InspectionLayer;
	private readonly picker: MapPicker;
	private readonly contextMenu: MapContextMenuTrigger;
	private readonly markerElement = summitElement();
	private readonly gestures: CooperativeGestures;
	private readonly labels: BaseMapLabels;
	private readonly events: TopoSceneEvents;
	private readonly view: ViewWatch;
	private summit: TopoSummit;
	private locale: Locale;
	private neighbours: readonly NearbyMountain[] = [];
	private summitShown = true;
	private pillAway = false;
	private releasePanels: () => void = () => {};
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
		locale: Locale,
		events: TopoSceneEvents
	) {
		this.summit = summit;
		this.locale = locale;
		this.events = events;
		this.gestures = new CooperativeGestures(container, locale);
		this.map = createFlatMap({
			container,
			locale,
			center: [summit.longitude, summit.latitude],
			zoom: summitZoom(summit.latitude, sizeOf(container)),
			minZoom: MAP_ZOOM_MIN,
			maxZoom: MAP_ZOOM_MAX,
			cooperativeGestures: this.gestures.wanted()
		});
		this.labels = new BaseMapLabels(this.map, locale);
		this.scale = new ScaleControl(unitSystem, locale, scaleMaxWidthPx(container.clientWidth));
		this.stack = addCornerControls(this.map, this.scale, locale);

		labelSummit(this.markerElement, summit, locale);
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
		this.view = watchView(this.map, events, () => this.destroyed);
		this.gestures.follow(this.map);
	}

	setSummit(summit: TopoSummit): void {
		if (this.destroyed) {
			return;
		}
		const moved = !sameTopoPlace(this.summit, summit);
		this.summit = summit;
		labelSummit(this.markerElement, summit, this.locale);
		this.marker.setLngLat([summit.longitude, summit.latitude]);
		if (moved) {
			// Another mountain: its own opening view at once, since easing across the world would
			// show places the reader never asked for.
			this.map.stop();
			this.intent = 'summit';
			this.framing = undefined;
			this.map.jumpTo(this.summitView());
			this.view.moved();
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

	setLocale(locale: Locale): void {
		if (this.destroyed) {
			return;
		}
		this.locale = locale;
		labelSummit(this.markerElement, this.summit, locale);
		this.scale.setLocale(locale);
		this.stack.setLocale(locale);
		this.gestures.setLocale(locale);
		this.labels.setLocale(locale);
		rewordMap(this.map, locale);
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
		const boxes = cornerControlBoxes(this.map);
		if (this.summitShown) {
			boxes.push(...this.summitBoxes());
		}

		return boxes;
	}

	setOneFingerPan(enabled: boolean): void {
		if (!this.destroyed) {
			this.gestures.setOneFinger(enabled);
		}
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
		this.releasePanels();
		this.view.dispose();
		this.gestures.dispose();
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
	// the pill's offset from the mark is measured, and both move together.
	private summitBoxes(): ScreenBox[] {
		const { root, pill } = this.markerElement;
		const { x, y } = this.project(this.summit.latitude, this.summit.longitude);
		const markRect = root.getBoundingClientRect();
		const halfWidth = markRect.width / 2;
		const halfHeight = markRect.height / 2;
		const mark = {
			left: x - halfWidth,
			top: y - halfHeight,
			right: x + halfWidth,
			bottom: y + halfHeight
		};
		const pillRect = pill.getBoundingClientRect();
		const left = mark.left + pillRect.left - markRect.left;
		const top = mark.top + pillRect.top - markRect.top;

		return [mark, { left, top, right: left + pillRect.width, bottom: top + pillRect.height }];
	}

	/** The sign gives way to the stage's controls and panels; the mark on the summit never does. */
	private giveWay(): void {
		const box = this.summitShown ? this.summitBoxes()[1] : undefined;
		if (this.destroyed || !box) {
			return;
		}
		const boxes = [...stageBoxes(this.map.getContainer()), ...cornerControlBoxes(this.map)];
		const away = runsUnder(box, boxes, this.pillAway);
		if (away !== this.pillAway) {
			this.pillAway = away;
			this.markerElement.pill.toggleAttribute('data-away', away);
		}
	}

	private listen(events: TopoSceneEvents): void {
		this.releasePanels = watchPanels(this.map.getContainer(), () => this.giveWay());
		this.map.on('resize', () => {
			this.scale.setMaxWidth(scaleMaxWidthPx(this.map.getContainer().clientWidth));
			this.framing = undefined;
			const { intent, target } = restorationAfterResize(this.intent, {
				summit: this.summitTarget(),
				surroundings: this.intent === 'surroundings' ? this.surroundings() : undefined
			});
			this.intent = intent;
			if (target) this.map.jumpTo(facingNorth(target));
			this.giveWay();
			events.onViewChange();
		});
		this.map.on('move', () => {
			this.giveWay();
			events.onViewChange();
		});
		// Only the reader's own gestures carry an original event; the buttons' easing does not.
		this.map.on('movestart', (event) => {
			if (event.originalEvent) this.intent = 'free';
		});
	}
}

interface CameraView extends CameraTarget {
	bearing: 0;
	pitch: 0;
}

// A north-up plan view, whatever the camera was before.
function facingNorth({ center, zoom }: CameraTarget): CameraView {
	return { center, zoom, bearing: 0, pitch: 0 };
}

export const createMapLibreTopoScene: CreateTopoMapScene = async ({
	container,
	summit,
	unitSystem,
	locale,
	events,
	signal
}) => {
	signal.throwIfAborted();

	return new MapLibreTopoScene(container, summit, unitSystem, locale, events);
};
