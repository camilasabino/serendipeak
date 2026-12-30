import type {
	GeoJSONSource,
	GeoJSONSourceSpecification,
	Map as MapLibreMap,
	MapMouseEvent
} from 'maplibre-gl';
import type { Coordinates } from '../../api/contract';
import { contains } from '../../nearby/screenBoxes';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import { previewOf, type MeasurementDrawing } from '../measurement';

const SOURCE = 'sp-measurement-preview';
const CASING = `${SOURCE}-casing`;
const LINE = `${SOURCE}-line`;
const END = `${SOURCE}-end`;

type GeoJsonData = Exclude<GeoJSONSourceSpecification['data'], string>;

const EMPTY: GeoJsonData = { type: 'FeatureCollection', features: [] };

interface Pixel {
	x: number;
	y: number;
}

// Chrome marks the mouse events a touch makes up after a tap; a finger is never hovering.
type CompatibilityMouseEvent = MouseEvent & { sourceCapabilities?: { firesTouchEvents?: boolean } };

/**
 * The rubber band: a dashed, quieter copy of the measurement line from the last place chosen to
 * wherever the reader is about to choose the next, in its own runtime source under the committed
 * layers so that place stays on top of it. It exists only while a place is awaited after the first,
 * and only that one leg is built as the pointer moves: the path chosen so far is not touched.
 *
 * The end is the mouse pointer while it is over the map and no button is held (a held button is a
 * drag of the map, and the line returns where the pointer is released), kept as a pixel and read through the map
 * each time, so a camera that moves under a resting pointer never leaves it on old ground. With no
 * pointer over the map and the keyboard in use inside the map's region, it is the map's centre,
 * the place Use map center takes. A touch never drives it: a finger moving is a drag, a pinch or a
 * scroll, and the places a tap chooses are drawn by the finished layers. Pointer and camera moves
 * redraw at most once a frame, straight to the map and never through React.
 */
export class MeasurementPreviewLayer {
	private drawing: MeasurementDrawing | undefined;
	private picking = false;
	private installed = false;
	private disposed = false;
	private drawn = false;
	private pointer: Pixel | undefined;
	private pressed = false;
	private frame: number | undefined;
	private followingFocus = false;

	constructor(
		private readonly map: MapLibreMap,
		private readonly reserved: () => readonly ScreenBox[]
	) {
		map.on('mousemove', this.onMouseMove);
		map.on('mousedown', this.onMouseMove);
		map.on('mouseup', this.onMouseMove);
		map.on('mouseout', this.onMouseOut);
		// A mark that moves past a resting pointer takes it and gives it back with no move in between.
		map.on('mouseover', this.onMouseMove);
		map.on('move', this.schedule);
	}

	install(ink: string, paper: string, beneath: string): void {
		if (this.disposed || this.installed) {
			return;
		}
		this.map.addSource(SOURCE, { type: 'geojson', data: EMPTY });
		this.map.addLayer(
			{
				id: CASING,
				type: 'line',
				source: SOURCE,
				filter: ['==', ['geometry-type'], 'LineString'],
				layout: { 'line-cap': 'round', 'line-join': 'round' },
				paint: { 'line-color': ink, 'line-opacity': 0.5, 'line-width': 5 }
			},
			beneath
		);
		this.map.addLayer(
			{
				id: LINE,
				type: 'line',
				source: SOURCE,
				filter: ['==', ['geometry-type'], 'LineString'],
				layout: { 'line-join': 'round' },
				paint: {
					'line-color': paper,
					'line-opacity': 0.9,
					'line-width': 2.5,
					'line-dasharray': [2, 1.5]
				}
			},
			beneath
		);
		this.map.addLayer(
			{
				id: END,
				type: 'circle',
				source: SOURCE,
				filter: ['==', ['geometry-type'], 'Point'],
				paint: {
					'circle-color': paper,
					'circle-opacity': 0.9,
					'circle-radius': 3,
					'circle-stroke-color': ink,
					'circle-stroke-width': 1.2
				}
			},
			beneath
		);
		this.installed = true;
		this.render();
	}

	update(drawing: MeasurementDrawing | undefined, picking: boolean): void {
		this.drawing = drawing;
		this.picking = picking;
		this.followFocus(this.awaitingNext());
		this.render();
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.cancelFrame();
		this.followFocus(false);
		this.map.off('mousemove', this.onMouseMove);
		this.map.off('mousedown', this.onMouseMove);
		this.map.off('mouseup', this.onMouseMove);
		this.map.off('mouseout', this.onMouseOut);
		this.map.off('mouseover', this.onMouseMove);
		this.map.off('move', this.schedule);
	}

	private awaitingNext(): boolean {
		return this.picking && this.drawing !== undefined;
	}

	// Arrow properties: attached and detached as the same listener.
	private readonly onMouseMove = (event: MapMouseEvent): void => {
		const original = event.originalEvent as CompatibilityMouseEvent;
		if (original.sourceCapabilities?.firesTouchEvents) {
			return;
		}
		this.pointer = { x: event.point.x, y: event.point.y };
		this.pressed = original.buttons !== 0;
		this.schedule();
	};

	private readonly onMouseOut = (event: MapMouseEvent): void => {
		const to = event.originalEvent.relatedTarget;
		if (to instanceof Node && this.map.getCanvasContainer().contains(to)) {
			return;
		}
		this.pointer = undefined;
		this.pressed = false;
		this.render();
	};

	private readonly schedule = (): void => {
		if (this.disposed || this.frame !== undefined || !this.awaitingNext()) {
			return;
		}
		this.frame = requestAnimationFrame(() => {
			this.frame = undefined;
			this.render();
		});
	};

	private readonly onFocusChange = (): void => this.schedule();

	private followFocus(follow: boolean): void {
		if (follow === this.followingFocus) {
			return;
		}
		this.followingFocus = follow;
		const toggle = follow ? 'addEventListener' : 'removeEventListener';
		document[toggle]('focusin', this.onFocusChange);
		document[toggle]('focusout', this.onFocusChange);
	}

	private cancelFrame(): void {
		if (this.frame !== undefined) {
			cancelAnimationFrame(this.frame);
			this.frame = undefined;
		}
	}

	private render(): void {
		this.cancelFrame();
		if (this.disposed || !this.installed) {
			return;
		}
		const preview = this.awaitingNext()
			? previewOf(this.drawing, this.picking, this.endpoint())
			: undefined;
		if (!preview && !this.drawn) {
			return;
		}
		this.drawn = preview !== undefined;
		(this.map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(
			preview
				? {
						type: 'FeatureCollection',
						features: [
							...preview.line.map((coordinates) => ({
								type: 'Feature' as const,
								properties: {},
								geometry: {
									type: 'LineString' as const,
									coordinates: coordinates.map((point) => [...point])
								}
							})),
							{
								type: 'Feature' as const,
								properties: {},
								geometry: { type: 'Point' as const, coordinates: [...preview.end] }
							}
						]
					}
				: EMPTY
		);
	}

	private endpoint(): Coordinates | undefined {
		// While a button is held the pointer is dragging the map, which the map does not report moves
		// of: the line would hang from a place the pointer has left.
		if (this.pressed) {
			return undefined;
		}
		if (this.pointer && !this.reserved().some((box) => contains(box, this.pointer!))) {
			const { lat, lng } = this.map.unproject([this.pointer.x, this.pointer.y]);

			return { latitude: lat, longitude: lng };
		}
		if (this.pointer || !this.keyboardInUse()) {
			return undefined;
		}
		const { lat, lng } = this.map.getCenter();

		return { latitude: lat, longitude: lng };
	}

	// Keyboard focus, as the browser judges it, on the map or on anything beside it in its region
	// (the measurement card among them): a mouse click or a tap never shows a focus ring.
	private keyboardInUse(): boolean {
		const active = document.activeElement;
		const region = this.map.getContainer().parentElement;

		return (
			active instanceof HTMLElement &&
			!!region?.contains(active) &&
			active.matches(':focus-visible')
		);
	}
}
