import type { Coordinates } from '../api/contract';
import type { Locale } from '../i18n/locales';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import type { UnitSystem } from '../units/unitSystem';
import type { LngLat, MeasurementDrawing } from './measurement';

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
 * it reads or moves the 3D stage's camera. The measurement and inspection overlays are each their
 * own operation beside the summit, never through the marker, so no switch of the summit's touches
 * them. Marks drawn over the map by others place themselves
 * from `project` and keep clear of `occupied`, read again whenever the scene reports a view change.
 */
export interface TopoMapScene {
	/** Moves or rewords the summit marker in place; the map's camera stays where it is. */
	setSummit(summit: TopoSummit): void;
	/** Draws or takes away the summit marker; the map, its own labels and its camera are untouched. */
	setSummitShown(shown: boolean): void;
	/** Rewords the scale in the reader's units at once; the map's camera stays where it is. */
	setUnitSystem(system: UnitSystem): void;
	/**
	 * Rewords everything the scene wrote itself, in place: the marker, the scale and the renderer's
	 * own notices. The map, its camera and its tiles are untouched.
	 */
	setLocale(locale: Locale): void;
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
	/**
	 * Hands the map the presented mountain's neighbours, which View surroundings may frame. The
	 * camera stays where it is: a neighbour list that changes never moves the map by itself.
	 */
	setNeighbours(neighbours: readonly NearbyMountain[]): void;
	/** Whether some neighbour can share a useful frame with the summit at the map's size now. */
	canViewSurroundings(): boolean;
	/**
	 * Frames the summit with the neighbours that fit usefully, facing north, as a function of the
	 * summit, the neighbours and the map's size alone. It keeps that frame when the map changes
	 * size until the reader moves the map. A no-op when no neighbour fits.
	 */
	viewSurroundings(): void;
	/** Puts the map back on the summit, facing north, at the zoom it opened with for the map size. */
	returnToSummit(): void;
	/**
	 * Draws the places chosen for a measurement and the line between them over the map's own layers,
	 * or takes them away. They keep to their geographic positions through every move of the map and
	 * belong to no marker switch; the map's camera stays where it is.
	 */
	showMeasurement(drawing: MeasurementDrawing | undefined): void;
	/**
	 * Marks the one place being inspected over the map's own layers, or takes it away. It keeps to
	 * its geographic position through every move of the map; the map's camera stays where it is.
	 */
	showInspection(place: LngLat | undefined): void;
	/**
	 * Whether a deliberate tap or click on the bare map, or Enter on the focused map for its centre,
	 * is reported as a place, whichever tool is taking one. Off, every gesture is the map's own. On,
	 * none is taken away from the map: dragging, pinching and scrolling the page never report a place.
	 */
	setPicking(enabled: boolean): void;
	/** Where the middle of the map lies now. */
	center(): Coordinates;
	zoom(direction: TopoZoomDirection): void;
	/** Idempotent. After it returns the scene holds no renderer, listener or worker reference. */
	destroy(): void;
}

export interface TopoSceneEvents {
	/**
	 * The view asked for is drawn well enough to be shown: heard for the opening view, and again
	 * after each setSummit that moves to another place. Never for the reader's own moves.
	 */
	onReady(): void;
	/** There is no map to show: its style or its base cartography never arrived. Never after destroy. */
	onFailure(error: unknown): void;
	/** The map moved or changed size, or its own marks changed: `project` and `occupied` answer anew. */
	onViewChange(): void;
	/** A place the reader chose while picking is on; the session decides which tool takes it. */
	onPick(place: Coordinates): void;
	/**
	 * A deliberate right-click on the bare map, with the place beneath it and where on the map it
	 * was made. Never heard for a touch, for a click that a drag ends, or over a control, a marker
	 * or what the provider's credit covers; only a click it reports has the browser's own menu held back.
	 */
	onContextMenu(place: Coordinates, at: MapPoint): void;
}

export interface TopoSceneRequest {
	container: HTMLElement;
	summit: TopoSummit;
	unitSystem: UnitSystem;
	locale: Locale;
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
