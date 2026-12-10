import type { Locale } from '../../i18n/locales';
import type { AtlasMarker } from '../../stage/globe/atlasMarkers';
import type { MarkerActivation } from '../../stage/globe/markerActivation';
import type { MapViewport } from '../../topo/summitView';
import type { TopoZoomDirection } from '../../topo/TopoMapScene';
import type { UnitSystem } from '../../units/unitSystem';
import type { AtlasCamera } from './atlasMapFraming';

/**
 * A flat, north-up map of the atlas's mountains. It owns its renderer, network use and markers, and
 * decides nothing about where to look: it is told, and reports what the reader did.
 */
export interface AtlasMapScene {
	/** Draws these mountains, replacing the set drawn before; an empty set takes them away. */
	setMarkers(markers: readonly AtlasMarker[]): void;
	/**
	 * Emphasizes this mountain's marker, or the cluster that holds it, and names it, until called
	 * again with `undefined`. The camera never moves to find it.
	 */
	highlight(slug: string | undefined): void;
	setUnitSystem(system: UnitSystem): void;
	/** Rewords what the scene wrote itself, in place; the map, its camera and marks stay. */
	setLocale(locale: Locale): void;
	/** A no-op wherever one finger moves the map already. */
	setOneFingerPan(enabled: boolean): void;
	/** `ease` is cut to a jump by the renderer when the reader prefers reduced motion. */
	moveCamera(camera: AtlasCamera, motion: 'ease' | 'jump'): void;
	camera(): AtlasCamera;
	size(): MapViewport;
	zoom(direction: TopoZoomDirection): void;
	/** Idempotent. After it returns the scene holds no renderer, listener or worker reference. */
	destroy(): void;
}

export interface AtlasSceneEvents {
	/** The opening view is drawn well enough to be shown. */
	onReady(): void;
	/** The map cannot be shown; heard at most once, never after destroy. */
	onFailure(error: unknown): void;
	/** The reader's own drag, wheel, pinch or key began moving the map. */
	onReaderMove(): void;
	/** The camera or the stage's shape changed, so a point on screen marks another place. */
	onViewChange(): void;
	/** A press on one mountain, or on several that cannot be told apart. */
	onActivate(activation: MarkerActivation): void;
	/** A press on a cluster. */
	onExpand(members: readonly AtlasMarker[]): void;
}

export interface AtlasSceneRequest {
	container: HTMLElement;
	camera: AtlasCamera;
	unitSystem: UnitSystem;
	locale: Locale;
	events: AtlasSceneEvents;
	/** Aborted when the map is no longer wanted; a scene created after that is never handed back. */
	signal: AbortSignal;
}

export type CreateAtlasMapScene = (request: AtlasSceneRequest) => Promise<AtlasMapScene>;
