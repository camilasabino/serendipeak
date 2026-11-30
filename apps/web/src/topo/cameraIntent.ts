import type { MapViewport } from './summitView';

/**
 * What the reader last asked of the camera: the summit's opening view, the summit with its
 * surroundings, or neither because they moved the map themselves. Only the first two are kept when
 * the map changes size; a view the reader made is never put back.
 */
export type CameraIntent = 'summit' | 'surroundings' | 'free';

export interface CameraTarget {
	center: [number, number];
	zoom: number;
}

export interface IntentViews {
	summit: CameraTarget;
	/** Undefined when no neighbour can share a frame at the map's size now. */
	surroundings: CameraTarget | undefined;
}

export interface Restoration {
	intent: CameraIntent;
	/** Where to put the camera, or undefined to leave it be. */
	target: CameraTarget | undefined;
}

/**
 * What the camera needs after the map changed size. A surroundings view that no longer has a
 * neighbour to frame gives way to the summit's own view, so the map never keeps showing a frame the
 * button that made it would no longer offer.
 */
export function restorationAfterResize(intent: CameraIntent, views: IntentViews): Restoration {
	if (intent === 'free') {
		return { intent, target: undefined };
	}
	if (intent === 'surroundings' && views.surroundings) {
		return { intent, target: views.surroundings };
	}

	return { intent: 'summit', target: views.summit };
}

/** How many of the map's longer side a move may cover and still be eased rather than jumped. */
export const EASED_TRAVEL_SIDES = 1.5;

/**
 * Whether a move to a place `pixelsAway` from the centre, measured at the zoom the map has now, is
 * short enough to ease. Easing a long way sweeps tiles of places the reader never asked for past
 * the screen; the map jumps there instead.
 */
export function easesTo(pixelsAway: number, viewport: MapViewport): boolean {
	return (
		Number.isFinite(pixelsAway) &&
		pixelsAway <= EASED_TRAVEL_SIDES * Math.max(viewport.width, viewport.height)
	);
}
