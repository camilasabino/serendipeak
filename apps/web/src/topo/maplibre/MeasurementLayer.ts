import type {
	GeoJSONSource,
	GeoJSONSourceSpecification,
	Map as MapLibreMap,
	MapMouseEvent
} from 'maplibre-gl';
import type { Coordinates } from '../../api/contract';
import { contains } from '../../nearby/screenBoxes';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import type { MeasurementDrawing } from '../measurement';
import styles from './MeasurementLayer.module.css';
import { MeasurementPreviewLayer } from './MeasurementPreviewLayer';

const SOURCE = 'sp-measurement';
const LINE_CASING = `${SOURCE}-line-casing`;
const LINE = `${SOURCE}-line`;
const POINT_HALO = `${SOURCE}-point-halo`;
const POINT = `${SOURCE}-point`;

// Read from the stylesheet's tokens so the overlay and the page's chrome share one palette; the
// fallbacks are the same values, for a document that has not loaded it.
const INK_TOKEN = ['--sp-basalt', '#110f0e'] as const;
const PAPER_TOKEN = ['--sp-snow', '#f3eee8'] as const;

type GeoJsonData = Exclude<GeoJSONSourceSpecification['data'], string>;

const EMPTY: GeoJsonData = { type: 'FeatureCollection', features: [] };

/**
 * A measurement's places and line, drawn as one runtime GeoJSON source with four layers above the
 * style's own, which the published style never learns of. Pale on dark, ringed in dark, so the line
 * reads over snow, rock and forest alike, and a disc that is dark with a pale ring cannot be taken
 * for the copper summit. It also hears where the reader picks while picking is on, and draws the
 * provisional line to the second place through `MeasurementPreviewLayer`.
 *
 * A pick is a click the map reports on its own canvas: the browser sends none after a drag, a pinch
 * or a scroll of the page, MapLibre drops the ones a mouse drag ends, and a click on a marker or a
 * popup inside the map has another target. A click that lands where the provider's credit, the scale
 * or the summit's marker is drawn is not a place either, though those let it through to the map.
 * The second click of a double click is the map's zoom.
 */
export class MeasurementLayer {
	private drawing: MeasurementDrawing | undefined;
	private installed = false;
	private picking = false;
	private disposed = false;
	private readonly preview: MeasurementPreviewLayer;

	constructor(
		private readonly map: MapLibreMap,
		private readonly onPick: (place: Coordinates) => void,
		/** What is drawn over the map where a click is not meant for the ground, in map pixels. */
		private readonly reserved: () => readonly ScreenBox[]
	) {
		this.preview = new MeasurementPreviewLayer(map, reserved);
		map.once('style.load', this.install);
		map.on('click', this.onClick);
		map.getCanvas().addEventListener('keydown', this.onKeyDown);
	}

	show(drawing: MeasurementDrawing | undefined): void {
		this.drawing = drawing;
		this.flush();
		this.preview.update(drawing, this.picking);
	}

	setPicking(enabled: boolean): void {
		this.picking = enabled;
		this.preview.update(this.drawing, enabled);
		this.map.getCanvasContainer().classList.toggle(styles.picking!, enabled);
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.picking = false;
		this.preview.dispose();
		this.map.off('style.load', this.install);
		this.map.off('click', this.onClick);
		this.map.getCanvas().removeEventListener('keydown', this.onKeyDown);
	}

	// Arrow properties: attached and detached as the same listener.
	private readonly install = (): void => {
		if (this.disposed || this.installed) {
			return;
		}
		const ink = tokenColor(this.map, INK_TOKEN);
		const paper = tokenColor(this.map, PAPER_TOKEN);
		this.map.addSource(SOURCE, { type: 'geojson', data: collectionOf(this.drawing) });
		this.map.addLayer({
			id: LINE_CASING,
			type: 'line',
			source: SOURCE,
			filter: ['==', ['geometry-type'], 'LineString'],
			layout: { 'line-cap': 'round', 'line-join': 'round' },
			paint: { 'line-color': ink, 'line-opacity': 0.8, 'line-width': 5.5 }
		});
		this.map.addLayer({
			id: LINE,
			type: 'line',
			source: SOURCE,
			filter: ['==', ['geometry-type'], 'LineString'],
			layout: { 'line-cap': 'round', 'line-join': 'round' },
			paint: { 'line-color': paper, 'line-width': 2.5 }
		});
		this.map.addLayer({
			id: POINT_HALO,
			type: 'circle',
			source: SOURCE,
			filter: ['==', ['geometry-type'], 'Point'],
			paint: { 'circle-color': ink, 'circle-opacity': 0.4, 'circle-radius': 8 }
		});
		this.map.addLayer({
			id: POINT,
			type: 'circle',
			source: SOURCE,
			filter: ['==', ['geometry-type'], 'Point'],
			paint: {
				'circle-color': ink,
				'circle-radius': 4.5,
				'circle-stroke-color': paper,
				'circle-stroke-width': 1.8
			}
		});
		this.preview.install(ink, paper, LINE_CASING);
		this.installed = true;
	};

	private flush(): void {
		if (this.disposed || !this.installed) {
			return;
		}
		(this.map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(collectionOf(this.drawing));
	}

	private readonly onClick = (event: MapMouseEvent): void => {
		const { originalEvent, lngLat, point } = event;
		if (
			!this.picking ||
			originalEvent.target !== this.map.getCanvas() ||
			originalEvent.detail > 1 ||
			this.reserved().some((box) => contains(box, point))
		) {
			return;
		}
		this.onPick({ latitude: lngLat.lat, longitude: lngLat.lng });
	};

	// The keyboard's way to a place: the map keeps its arrow keys for moving, and Enter takes the
	// middle of what it shows.
	private readonly onKeyDown = (event: KeyboardEvent): void => {
		if (
			!this.picking ||
			event.key !== 'Enter' ||
			event.repeat ||
			event.altKey ||
			event.ctrlKey ||
			event.metaKey ||
			event.shiftKey
		) {
			return;
		}
		event.preventDefault();
		const { lat, lng } = this.map.getCenter();
		this.onPick({ latitude: lat, longitude: lng });
	};
}

function collectionOf(drawing: MeasurementDrawing | undefined): GeoJsonData {
	if (!drawing) {
		return EMPTY;
	}

	return {
		type: 'FeatureCollection',
		features: [
			...drawing.line.map((coordinates) => ({
				type: 'Feature',
				properties: {},
				geometry: { type: 'LineString', coordinates: coordinates.map((point) => [...point]) }
			})),
			...drawing.endpoints.map((point) => ({
				type: 'Feature',
				properties: {},
				geometry: { type: 'Point', coordinates: [...point] }
			}))
		]
	};
}

function tokenColor(map: MapLibreMap, [name, fallback]: readonly [string, string]): string {
	return getComputedStyle(map.getContainer()).getPropertyValue(name).trim() || fallback;
}
