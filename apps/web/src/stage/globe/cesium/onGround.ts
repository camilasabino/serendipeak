import type { Cartesian3, Globe } from 'cesium';
import type { CesiumModule } from './CesiumModule';

/**
 * Where a mark clamped to the terrain is drawn. On sharp summits the terrain is hundreds of metres
 * below the catalog's height, so a place worked out from the catalog alone would miss the mark.
 */
export function onGround(cesium: CesiumModule, globe: Globe, position: Cartesian3): Cartesian3 {
	const place = cesium.Cartographic.fromCartesian(position);
	const height = place && globe.getHeight(place);

	return height === undefined
		? position
		: cesium.Cartesian3.fromRadians(place.longitude, place.latitude, height);
}
