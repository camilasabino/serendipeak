import type { Locale } from '../../i18n/locales';
import type { UnitSystem } from '../../units/unitSystem';
import type { Destroyable } from '../lifecycle';
import type { AtlasMarker } from './atlasMarkers';
import type { SceneTarget } from './camera';
import type { CameraReading } from './cameraReading';
import type { CameraOutcome } from './choreography';
import type { LookState } from './glidePath';
import type { Ground } from './ground';
import type { MarkerActivation } from './markerActivation';
import type { MountainPlacement, ResetResult } from './mountainCamera';
import type { ViewOrientation } from './orientation';
import type { ScaleReading } from './scaleBar';
import type { StageSize } from './stageFrame';
import type { SightingRequest, SummitSightings } from './summitSighting';
import type { ZoomDirection, ZoomResult } from './zoomStep';

export type RefitResult = 'refitted' | 'busy' | 'unavailable';

export interface GlobeScene extends Destroyable, Ground {
	/** Places the globe look for a cinematic reveal. Returns false when the reveal is direct. */
	prepareReveal(target: SceneTarget): boolean;
	showMountain(target: SceneTarget, placement: MountainPlacement): Promise<CameraOutcome>;
	/**
	 * Lets go of the presented mountain: any presentation stops where it is, its summit marker goes
	 * and Reset no longer returns to it. The camera stays put and later presentations still work.
	 */
	clearTarget(): void;
	/**
	 * Clears any target and moves to a free look; `animate` false places it at once. A flight gives
	 * way to the reader: their first press or wheel on the globe cancels it, resolving `interrupted`,
	 * and the gesture goes on from wherever the camera had got to. Under reduced motion the look is
	 * always placed at once.
	 */
	showOverview(look: LookState, animate: boolean): Promise<CameraOutcome>;
	/**
	 * Moves a free camera along its line of sight to `rangeMeters`, keeping its heading, tilt and
	 * place on the globe, and any orbit in progress keeps turning. `busy` while a flight owns the
	 * camera, `unavailable` where the camera cannot be placed.
	 */
	refitRange(rangeMeters: number): RefitResult;
	/** Whether ambient motion may run at all: never while the reader prefers reduced motion. */
	canOrbit(): boolean;
	/**
	 * Turns the camera slowly around the polar axis, keeping its altitude and tilt, one full turn
	 * every `periodSeconds`. It halts on stopOrbit(), any camera movement it did not make, or a
	 * switch to reduced motion; `onHalted` reports the latter two. Returns false if it cannot start.
	 */
	startOrbit(periodSeconds: number, onHalted: () => void): boolean;
	stopOrbit(): void;
	/**
	 * Circles the camera around the summit of the mountain it arrived at, from wherever the camera
	 * is now, keeping its range and the summit's place on screen, one revolution every
	 * `periodSeconds`. Its tilt holds too, except where rising ground ahead makes it climb around the
	 * summit, settling back once past. Kept apart from the atlas orbit, which it stops. It halts on
	 * stopMountainOrbit(), any camera movement it did not make, a flight, ground it cannot climb
	 * gently enough to clear or a switch to reduced motion; `onHalted` reports all but the first.
	 * Returns false if it cannot start, as while a flight owns the camera or no mountain has been
	 * arrived at.
	 */
	startMountainOrbit(periodSeconds: number, onHalted: () => void): boolean;
	/** Leaves the camera where the orbit had brought it. Idempotent. */
	stopMountainOrbit(): void;
	/**
	 * Draws these mountains on the globe, replacing the set drawn before, or with `undefined` takes
	 * them away at once. Markers only show where they can be seen: in front of the camera, above the
	 * horizon and inside the stage, and never move the camera.
	 */
	setAtlasMarkers(markers: readonly AtlasMarker[] | undefined): void;
	/**
	 * Whether the summit marker of the presented mountain is drawn, the disc and its pill, drawn
	 * until told otherwise. Hiding leaves the mountain presented: the camera, its orbit pivot and
	 * Reset are untouched, a mountain presented while hidden is simply not drawn, and showing again
	 * redraws the marker of the one presented now. Idempotent, and never restarts a presentation.
	 */
	setSummitMarkerVisible(visible: boolean): void;
	/**
	 * Whether the scene is presenting the atlas. The atlas wears a darker look that fades with the
	 * camera's height and never applies to a mountain; the first call places it at once, later ones
	 * fade, and reduced motion always places it at once. Independent of the markers drawn.
	 */
	setAtlasPresentation(active: boolean): void;
	/**
	 * Emphasizes the atlas marker of this mountain, as a pointer resting on it does, until called
	 * again with `undefined`. A marker that is not drawn shows nothing and the camera never moves
	 * to find it.
	 */
	highlightAtlasMarker(slug: string | undefined): void;
	/**
	 * Clicks and taps on drawn atlas markers, resolved on screen; a drag is never one. Nothing is
	 * heard while no markers are drawn. A new subscription replaces the previous one.
	 */
	subscribeMarkerActivation(listener: (activation: MarkerActivation) => void): () => void;
	/**
	 * The unit system the scene words its measurements in: the summit pill, the atlas preview pill
	 * and the scale bar, metric until told otherwise. It only redraws those labels, in place, and
	 * is idempotent: the camera, the markers and the Viewer are never touched, and a flight in the
	 * air flies on.
	 */
	setUnitSystem(system: UnitSystem): void;
	/**
	 * The language the scene words its figures in, English until told otherwise. Redraws those
	 * labels in place on the same terms as `setUnitSystem`.
	 */
	setLocale(locale: Locale): void;
	/**
	 * Whether a flight owns the camera, heard each time that changes: a flight between mountains, a
	 * Reset, or a reframe after the stage changes shape. Nothing is heard for a camera placed at
	 * once, never from after destroy. A new subscription replaces the previous one.
	 */
	subscribeFlight(listener: (flying: boolean) => void): () => void;
	/** Direct input on the globe, a press or a wheel. A new subscription replaces the previous one. */
	subscribeInteraction(listener: () => void): () => void;
	/**
	 * Resolves when the view is worth showing: every tile it asked for has loaded, or its ground is
	 * drawn and only refinement is still due. Also when superseded by a later call, or destroyed.
	 */
	whenViewReady(): Promise<void>;
	updateStage(size: StageSize): void;
	/**
	 * Where the requested summits lie relative to the camera, heard when the camera, the stage size
	 * or the loaded terrain changes the reading, at most once per frame. It never moves the camera
	 * and keeps working through flights, orbits and gestures. Releasing it, or a scene destroyed
	 * under it, is heard as `undefined`. A new subscription replaces the previous one.
	 */
	subscribeSightings(
		request: SightingRequest,
		listener: (sightings: SummitSightings | undefined) => void
	): () => void;
	/** A new subscription replaces the previous one. */
	subscribeOrientation(listener: (orientation: ViewOrientation | undefined) => void): () => void;
	subscribeImageryHealth(listener: (degraded: boolean) => void): () => void;
	/**
	 * The scene can no longer render: its render loop failed and does not come back. Heard at most
	 * once, never from inside a call into the scene, and never after destroy. A new subscription
	 * replaces the previous one.
	 */
	subscribeFailure(listener: (error: unknown) => void): () => void;
	/** A new subscription replaces the previous one. */
	subscribeScale(listener: (reading: ScaleReading | undefined) => void): () => void;
	resetView(): ResetResult;
	/** One explicit zoom step; `unavailable` while choreography owns the camera. */
	zoomView(direction: ZoomDirection): ZoomResult;
	/** The live canonical pose, or undefined while a flight runs or the view cannot be read. */
	readCamera(): CameraReading | undefined;
	/** Idempotent. After it returns the scene owns no listener, timer or Viewer. */
	destroy(): void;
}
