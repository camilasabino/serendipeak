import type { CameraFit, EdgePadding, FitBounds, GeoBounds } from '../surroundings';
import type { MapViewport } from '../summitView';

const TILE_PIXELS = 512;
const MAX_ZOOM = 16;

const worldX = (longitude: number): number => (longitude + 180) / 360;
const worldY = (latitude: number): number =>
	0.5 - Math.log(Math.tan(Math.PI / 4 + (latitude * Math.PI) / 360)) / (2 * Math.PI);
const longitudeOf = (x: number): number => x * 360 - 180;
const latitudeOf = (y: number): number =>
	(360 / Math.PI) * Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) - 90;

/**
 * A stand-in for MapLibre's `cameraForBounds` on a north-up Mercator map, to run the selection
 * without a renderer: the highest zoom whose padded frame holds the bounds, centred on them. The
 * real map is checked against it in the browser suite.
 */
export function mercatorFit({ width, height }: MapViewport): FitBounds {
	return (bounds: GeoBounds, padding: EdgePadding): CameraFit | undefined => {
		const spanX = worldX(bounds.east) - worldX(bounds.west);
		const spanY = worldY(bounds.south) - worldY(bounds.north);
		const availableWidth = width - padding.left - padding.right;
		const availableHeight = height - padding.top - padding.bottom;
		if (availableWidth <= 0 || availableHeight <= 0) {
			return undefined;
		}

		const scale = Math.min(availableWidth / spanX, availableHeight / spanY) / TILE_PIXELS;
		const zoom = Math.min(Math.log2(scale), MAX_ZOOM);
		const worldSize = TILE_PIXELS * 2 ** zoom;
		const x =
			(worldX(bounds.west) + worldX(bounds.east)) / 2 -
			(padding.left - padding.right) / 2 / worldSize;
		const y =
			(worldY(bounds.north) + worldY(bounds.south)) / 2 -
			(padding.top - padding.bottom) / 2 / worldSize;

		return { center: [longitudeOf(x), latitudeOf(y)], zoom };
	};
}
