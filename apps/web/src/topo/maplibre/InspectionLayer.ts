import type { GeoJSONSource, GeoJSONSourceSpecification, Map as MapLibreMap } from 'maplibre-gl';
import type { LngLat } from '../measurement';
import { overlayColors } from './overlayColors';

const SOURCE = 'sp-inspection';
const POINT_HALO = `${SOURCE}-point-halo`;
const POINT = `${SOURCE}-point`;

type GeoJsonData = Exclude<GeoJSONSourceSpecification['data'], string>;

const EMPTY: GeoJsonData = { type: 'FeatureCollection', features: [] };

/**
 * The place being inspected, drawn as one runtime GeoJSON point above the style's own layers, which
 * the published style never learns of. It is the measurement's disc, dark with a pale ring, so the
 * two tools mark a place alike and neither can be taken for the copper summit. The point is a
 * geographic position, so the map keeps it on the ground through every move of the camera, and
 * draws it at whichever copy of the world is on screen.
 */
export class InspectionLayer {
	private place: LngLat | undefined;
	private installed = false;
	private disposed = false;

	constructor(private readonly map: MapLibreMap) {
		map.once('style.load', this.install);
	}

	show(place: LngLat | undefined): void {
		this.place = place;
		this.flush();
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.map.off('style.load', this.install);
	}

	// Arrow property: attached and detached as the same listener.
	private readonly install = (): void => {
		if (this.disposed || this.installed) {
			return;
		}
		const { ink, paper } = overlayColors(this.map);
		this.map.addSource(SOURCE, { type: 'geojson', data: collectionOf(this.place) });
		this.map.addLayer({
			id: POINT_HALO,
			type: 'circle',
			source: SOURCE,
			paint: { 'circle-color': ink, 'circle-opacity': 0.4, 'circle-radius': 8 }
		});
		this.map.addLayer({
			id: POINT,
			type: 'circle',
			source: SOURCE,
			paint: {
				'circle-color': ink,
				'circle-radius': 4.5,
				'circle-stroke-color': paper,
				'circle-stroke-width': 1.8
			}
		});
		this.installed = true;
	};

	private flush(): void {
		if (this.disposed || !this.installed) {
			return;
		}
		(this.map.getSource(SOURCE) as GeoJSONSource | undefined)?.setData(collectionOf(this.place));
	}
}

function collectionOf(place: LngLat | undefined): GeoJsonData {
	if (!place) {
		return EMPTY;
	}

	return {
		type: 'FeatureCollection',
		features: [
			{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [...place] } }
		]
	};
}
