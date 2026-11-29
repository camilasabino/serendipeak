import {
	placeMarkers,
	type MarkerBox,
	type MarkerFrame,
	type MarkerRequest
} from '../nearby/placeMarkers';

/**
 * Marks the neighbouring summits whose own position lies on the map as it is shown: a summit past
 * the map's edge is not marked at all, never pinned to the edge or pointed at, and the map never
 * moves to bring one in. Those in view are placed as on the 3D stage: each disc exactly where its
 * summit stands or not at all, its label beside it where there is room, nearest mountain first.
 */
export function placeNearbyMarks(
	requests: readonly MarkerRequest[],
	frame: MarkerFrame
): MarkerBox[] {
	const inView = requests.filter(
		({ x, y }) => x >= 0 && y >= 0 && x <= frame.width && y <= frame.height
	);

	return placeMarkers(inView, frame);
}
