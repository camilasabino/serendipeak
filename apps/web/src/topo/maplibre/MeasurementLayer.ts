import type {
	FilterSpecification,
	GeoJSONSource,
	GeoJSONSourceSpecification,
	Map as MapLibreMap
} from 'maplibre-gl';
import type { ScreenBox } from '../../stage/globe/atlasMarkers';
import type { LngLat, MeasurementDrawing } from '../measurement';
import { MeasurementPreviewLayer } from './MeasurementPreviewLayer';
import { overlayColors } from './overlayColors';

const SOURCE = 'sp-measurement';
const LINE_CASING = `${SOURCE}-line-casing`;
const LINE = `${SOURCE}-line`;
const VERTEX_HALO = `${SOURCE}-vertex-halo`;
const VERTEX = `${SOURCE}-vertex`;
const POINT_HALO = `${SOURCE}-point-halo`;
const POINT = `${SOURCE}-point`;

const IS_VERTEX: FilterSpecification = [
	'all',
	['==', ['geometry-type'], 'Point'],
	['==', ['get', 'kind'], 'vertex']
];
const IS_ENDPOINT: FilterSpecification = [
	'all',
	['==', ['geometry-type'], 'Point'],
	['==', ['get', 'kind'], 'endpoint']
];

type GeoJsonData = Exclude<GeoJSONSourceSpecification['data'], string>;

const EMPTY: GeoJsonData = { type: 'FeatureCollection', features: [] };

/**
 * A measurement's places and line, drawn as one runtime GeoJSON source with six layers above the
 * style's own, which the published style never learns of. Pale on dark, ringed in dark, so the line
 * reads over snow, rock and forest alike, and a disc that is dark with a pale ring cannot be taken
 * for the copper summit. The places between the first and the last are the same discs, smaller, so
 * the ends of a long path stay the ones the eye finds. The source is rewritten when a place is
 * added, undone or cleared, not as the pointer moves: the provisional line to the next place is
 * `MeasurementPreviewLayer`'s, in a source of its own. Where the reader picks is `MapPicker`'s
 * concern, shared with the other tools of the map.
 */
export class MeasurementLayer {
	private drawing: MeasurementDrawing | undefined;
	private installed = false;
	private picking = false;
	private disposed = false;
	private readonly preview: MeasurementPreviewLayer;

	constructor(
		private readonly map: MapLibreMap,
		/** What is drawn over the map where the pointer is not over the ground, in map pixels. */
		reserved: () => readonly ScreenBox[]
	) {
		this.preview = new MeasurementPreviewLayer(map, reserved);
		map.once('style.load', this.install);
	}

	show(drawing: MeasurementDrawing | undefined): void {
		this.drawing = drawing;
		this.flush();
		this.preview.update(drawing, this.picking);
	}

	setPicking(enabled: boolean): void {
		this.picking = enabled;
		this.preview.update(this.drawing, enabled);
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.picking = false;
		this.preview.dispose();
		this.map.off('style.load', this.install);
	}

	// Arrow properties: attached and detached as the same listener.
	private readonly install = (): void => {
		if (this.disposed || this.installed) {
			return;
		}
		const { ink, paper } = overlayColors(this.map);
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
			id: VERTEX_HALO,
			type: 'circle',
			source: SOURCE,
			filter: IS_VERTEX,
			paint: { 'circle-color': ink, 'circle-opacity': 0.4, 'circle-radius': 5.5 }
		});
		this.map.addLayer({
			id: VERTEX,
			type: 'circle',
			source: SOURCE,
			filter: IS_VERTEX,
			paint: {
				'circle-color': ink,
				'circle-radius': 3,
				'circle-stroke-color': paper,
				'circle-stroke-width': 1.4
			}
		});
		this.map.addLayer({
			id: POINT_HALO,
			type: 'circle',
			source: SOURCE,
			filter: IS_ENDPOINT,
			paint: { 'circle-color': ink, 'circle-opacity': 0.4, 'circle-radius': 8 }
		});
		this.map.addLayer({
			id: POINT,
			type: 'circle',
			source: SOURCE,
			filter: IS_ENDPOINT,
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
			...drawing.vertices.map((point) => pointOf(point, 'vertex')),
			...drawing.endpoints.map((point) => pointOf(point, 'endpoint'))
		]
	};
}

function pointOf(point: LngLat, kind: 'vertex' | 'endpoint') {
	return {
		type: 'Feature' as const,
		properties: { kind },
		geometry: { type: 'Point' as const, coordinates: [...point] }
	};
}
