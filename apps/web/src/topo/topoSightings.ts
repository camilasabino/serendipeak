import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { UNKNOWN_SIGHTING, type SummitSightings } from '../stage/globe/summitSighting';
import type { MapPoint } from './TopoMapScene';

/**
 * Reads the neighbours' places on the map as the stage's indicator layout reads a camera's: each
 * summit at where the map puts it, which may lie far outside the viewport. The map's own projection
 * carries its rotation, so a direction taken from the viewport's centre to a summit is the one on
 * screen. Nothing hides a summit behind terrain on a flat map, so none is marked concealed, and the
 * presented summit is left unknown: the map's own marker is reported as an obstacle instead.
 */
export function topoSightings(
	mountains: readonly NearbyMountain[],
	project: (latitude: number, longitude: number) => MapPoint | undefined,
	viewport: { width: number; height: number }
): SummitSightings {
	return {
		viewport,
		presented: UNKNOWN_SIGHTING,
		nearby: mountains.map(({ slug, coordinates }) => {
			const point = project(coordinates.latitude, coordinates.longitude);

			return {
				slug,
				sighting:
					point && Number.isFinite(point.x) && Number.isFinite(point.y)
						? { kind: 'ahead', x: point.x, y: point.y }
						: UNKNOWN_SIGHTING
			};
		})
	};
}
