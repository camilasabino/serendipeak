import type { ScreenBox } from '../stage/globe/atlasMarkers';
import type { UnitSystem } from '../units/unitSystem';

/** The presented mountain as the map marks it. */
export interface TopoSummit {
	name: string;
	latitude: number;
	longitude: number;
	/** The elevation already worded in the reader's unit system. */
	elevationText: string;
}

export type TopoZoomDirection = 'in' | 'out';

/** A place on the map, in CSS pixels from the map's top left corner. */
export interface MapPoint {
	x: number;
	y: number;
}

/**
 * A topographic map of one summit's surroundings. It owns its renderer and network use; nothing in
 * it reads or moves the 3D stage's camera. Route overlays would join it as their own operations
 * beside the summit, never through the marker. Marks drawn over the map by others place themselves
 * from `project` and keep clear of `occupied`, read again whenever the scene reports a view change.
 */
export interface TopoMapScene {
	/** Moves or rewords the summit marker in place; the map's camera stays where it is. */
	setSummit(summit: TopoSummit): void;
	/** Draws or takes away the summit marker; the map, its own labels and its camera are untouched. */
	setSummitShown(shown: boolean): void;
	/** Rewords the scale in the reader's units at once; the map's camera stays where it is. */
	setUnitSystem(system: UnitSystem): void;
	/** Where a geographic position falls on the map as it is shown now. */
	project(latitude: number, longitude: number): MapPoint;
	/** The map's size in CSS pixels. */
	size(): { width: number; height: number };
	/** What the summit marker and the provider's required credits cover now, in map pixels. */
	occupied(): readonly ScreenBox[];
	/**
	 * Lets one finger move the map where it would scroll the page; two fingers always do. A no-op
	 * wherever one finger moves the map already.
	 */
	setOneFingerPan(enabled: boolean): void;
	/** Puts the map back on the summit, facing north, at the zoom it opened with for the map size. */
	returnToSummit(): void;
	zoom(direction: TopoZoomDirection): void;
	/** Idempotent. After it returns the scene holds no renderer, listener or worker reference. */
	destroy(): void;
}

export interface TopoSceneEvents {
	/** The map's style is loaded: from here on it draws, filling in tiles as they arrive. */
	onReady(): void;
	/** The map cannot be shown; heard at most once, never after destroy. */
	onFailure(error: unknown): void;
	/** The map moved or changed size, or its own marks changed: `project` and `occupied` answer anew. */
	onViewChange(): void;
}

export interface TopoSceneRequest {
	container: HTMLElement;
	summit: TopoSummit;
	unitSystem: UnitSystem;
	events: TopoSceneEvents;
	/** Aborted when the map is no longer wanted; a scene created after that is never handed back. */
	signal: AbortSignal;
}

export type CreateTopoMapScene = (request: TopoSceneRequest) => Promise<TopoMapScene>;

/** Whether two summits are the same place, whatever their wording: a unit change keeps it. */
export function sameTopoPlace(a: TopoSummit, b: TopoSummit): boolean {
	return a.latitude === b.latitude && a.longitude === b.longitude;
}

export function sameTopoSummit(a: TopoSummit, b: TopoSummit): boolean {
	return (
		a.name === b.name &&
		a.latitude === b.latitude &&
		a.longitude === b.longitude &&
		a.elevationText === b.elevationText
	);
}
