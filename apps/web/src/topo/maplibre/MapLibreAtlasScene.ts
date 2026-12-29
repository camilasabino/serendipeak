import type { Map as MapLibreMap, MapMouseEvent } from 'maplibre-gl';
import {
	ATLAS_MAP_ZOOM_MAX,
	minZoomFor,
	wrapLongitude,
	type AtlasCamera
} from '../../atlas/map/atlasMapFraming';
import type {
	AtlasMapScene,
	AtlasSceneEvents,
	CreateAtlasMapScene
} from '../../atlas/map/AtlasMapScene';
import type { Locale } from '../../i18n/locales';
import { contains } from '../../nearby/screenBoxes';
import type { AtlasMarker, ScreenBox } from '../../stage/globe/atlasMarkers';
import type { PointerPrecision } from '../../stage/globe/markerHits';
import { watchPanels } from '../../stage/stageBoxes';
import type { UnitSystem } from '../../units/unitSystem';
import { scaleMaxWidthPx } from '../topoScale';
import type { TopoZoomDirection } from '../TopoMapScene';
import { AtlasMarkerLayer } from './AtlasMarkerLayer';
import markerStyles from './AtlasMarker.module.css';
import {
	addCornerControls,
	CooperativeGestures,
	cornerControlBoxes,
	createFlatMap,
	sizeOf,
	watchView,
	type CornerStack,
	type StackCorner,
	type ViewWatch
} from './baseMap';
import { BaseMapLabels } from './baseMapLabels';
import { rewordMap } from './mapWording';
import { ScaleControl } from './ScaleControl';

const ZOOM_STEP = 1;
const FLIGHT_MILLISECONDS = 900;
const NARROW_STAGE_PX = 480;

// MapLibre zooms in to meet a raised floor, so the floor never rises above the zoom in view: a
// stage that widens shows more to each side instead.
function zoomFloor(size: { width: number; height: number }, zoom: number): number {
	return Math.min(minZoomFor(size), zoom);
}

// A narrow stage holds the whole height of the world, so the map cannot be panned up to free the
// southern summits from controls over its bottom-left corner. They stand to the right instead.
function stackCorner(width: number): StackCorner {
	return width < NARROW_STAGE_PX ? 'bottom-right' : 'bottom-left';
}

// A click says what made it where the browser reports it as a pointer event; otherwise the device's
// primary pointer stands in.
function precisionOf(event: MouseEvent): PointerPrecision {
	const type = 'pointerType' in event ? event.pointerType : '';
	if (type === 'touch') return 'coarse';
	if (type === 'mouse' || type === 'pen') return 'fine';

	return matchMedia('(pointer: coarse)').matches ? 'coarse' : 'fine';
}

// The stage's own controls laid over the map, shown ones only: the globe's lie hidden beneath it.
function stageControlBoxes(container: HTMLElement): ScreenBox[] {
	const origin = container.getBoundingClientRect();
	const controls = container.closest('[data-stage]')?.querySelectorAll('[data-stage-obstacle]');

	return [...(controls ?? [])]
		.filter((control) => control.checkVisibility?.({ visibilityProperty: true }) !== false)
		.map((control) => {
			const { left, top, right, bottom } = control.getBoundingClientRect();

			return {
				left: left - origin.left,
				top: top - origin.top,
				right: right - origin.left,
				bottom: bottom - origin.top
			};
		});
}

class MapLibreAtlasScene implements AtlasMapScene {
	private readonly map: MapLibreMap;
	private readonly scale: ScaleControl;
	private readonly markers: AtlasMarkerLayer;
	private readonly gestures: CooperativeGestures;
	private readonly labels: BaseMapLabels;
	private readonly stack: CornerStack;
	private readonly view: ViewWatch;
	private readonly releasePanels: () => void;
	private destroyed = false;

	constructor(
		container: HTMLElement,
		camera: AtlasCamera,
		unitSystem: UnitSystem,
		locale: Locale,
		private readonly events: AtlasSceneEvents
	) {
		this.gestures = new CooperativeGestures(container, locale);
		this.map = createFlatMap({
			container,
			locale,
			center: [camera.longitude, camera.latitude],
			zoom: camera.zoom,
			minZoom: zoomFloor(sizeOf(container), camera.zoom),
			maxZoom: ATLAS_MAP_ZOOM_MAX,
			cooperativeGestures: this.gestures.wanted()
		});
		this.labels = new BaseMapLabels(this.map, locale);
		this.scale = new ScaleControl(unitSystem, locale, scaleMaxWidthPx(container.clientWidth));
		this.stack = addCornerControls(
			this.map,
			this.scale,
			locale,
			stackCorner(container.clientWidth)
		);
		this.markers = new AtlasMarkerLayer(this.map, unitSystem, locale, () => [
			...cornerControlBoxes(this.map),
			...stageControlBoxes(container)
		]);
		this.listen();
		this.releasePanels = watchPanels(container, () => this.markers.update());
		this.view = watchView(this.map, events, () => this.destroyed);
		this.gestures.follow(this.map);
	}

	setMarkers(markers: readonly AtlasMarker[]): void {
		if (!this.destroyed) {
			this.markers.setMarkers(markers);
		}
	}

	highlight(slug: string | undefined): void {
		if (!this.destroyed) {
			this.markers.highlight(slug);
		}
	}

	setUnitSystem(system: UnitSystem): void {
		if (!this.destroyed) {
			this.scale.setUnitSystem(system);
			this.markers.setUnitSystem(system);
		}
	}

	setLocale(locale: Locale): void {
		if (!this.destroyed) {
			this.scale.setLocale(locale);
			this.stack.setLocale(locale);
			this.markers.setLocale(locale);
			this.gestures.setLocale(locale);
			this.labels.setLocale(locale);
			rewordMap(this.map, locale);
		}
	}

	setOneFingerPan(enabled: boolean): void {
		if (!this.destroyed) {
			this.gestures.setOneFinger(enabled);
		}
	}

	moveCamera({ latitude, longitude, zoom }: AtlasCamera, motion: 'ease' | 'jump'): void {
		if (this.destroyed) {
			return;
		}
		const view = { center: [longitude, latitude] as [number, number], zoom, bearing: 0, pitch: 0 };
		if (motion === 'jump') {
			this.map.jumpTo(view);
		} else {
			this.map.flyTo({ ...view, duration: FLIGHT_MILLISECONDS });
		}
	}

	camera(): AtlasCamera {
		const { lat, lng } = this.map.getCenter();

		return { latitude: lat, longitude: wrapLongitude(lng), zoom: this.map.getZoom() };
	}

	size(): { width: number; height: number } {
		return sizeOf(this.map.getContainer());
	}

	zoom(direction: TopoZoomDirection): void {
		if (!this.destroyed) {
			const step = direction === 'in' ? ZOOM_STEP : -ZOOM_STEP;
			this.map.easeTo({ zoom: this.map.getZoom() + step });
		}
	}

	destroy(): void {
		if (this.destroyed) {
			return;
		}
		this.destroyed = true;
		this.releasePanels();
		this.view.dispose();
		this.gestures.dispose();
		this.markers.dispose();
		this.map.remove();
	}

	private listen(): void {
		this.map.on('resize', () => {
			const size = this.size();
			this.scale.setMaxWidth(scaleMaxWidthPx(size.width));
			this.map.setMinZoom(zoomFloor(size, this.map.getZoom()));
			this.stack.moveTo(stackCorner(size.width));
			this.markers.update();
			this.events.onViewChange();
		});
		this.map.on('move', () => {
			this.markers.update();
			this.events.onViewChange();
		});
		// Only the reader's own gestures carry an original event; a flight and the buttons do not. A
		// drag or a wheel that interrupts a flight starts no new movement, so each is heard too.
		const readerMoved = (event: { originalEvent?: unknown }) => {
			if (event.originalEvent) this.events.onReaderMove();
		};
		this.map.on('movestart', readerMoved);
		this.map.on('dragstart', readerMoved);
		this.map.on('zoomstart', readerMoved);
		this.map.on('click', this.onClick);
		this.map.on('mousemove', (event: MapMouseEvent) => this.point(event));
		this.map.on('mouseout', () => this.point(undefined));
	}

	private point(event: MapMouseEvent | undefined): void {
		const onMap = event?.originalEvent.target === this.map.getCanvas();
		const pointing = this.markers.hover(onMap ? event.point : undefined);
		this.map.getContainer().classList.toggle(markerStyles.pointing!, pointing);
	}

	// The browser sends no click after a drag, a pinch or a scroll of the page. A click over the
	// credit or the scale is not for what lies beneath, and a double click's second is the map's zoom.
	private readonly onClick = ({ originalEvent, point }: MapMouseEvent): void => {
		if (
			originalEvent.target !== this.map.getCanvas() ||
			originalEvent.detail > 1 ||
			cornerControlBoxes(this.map).some((box) => contains(box, point))
		) {
			return;
		}
		const press = this.markers.press(point, precisionOf(originalEvent));
		if (press.kind === 'activate') {
			this.events.onActivate(press.activation);
		} else if (press.kind === 'expand') {
			this.events.onExpand(press.members);
		}
	};
}

export const createMapLibreAtlasScene: CreateAtlasMapScene = async ({
	container,
	camera,
	unitSystem,
	locale,
	events,
	signal
}) => {
	signal.throwIfAborted();

	return new MapLibreAtlasScene(container, camera, unitSystem, locale, events);
};
