import type { Cartesian3 as Cartesian3Value, TerrainProvider, Viewer } from 'cesium';
import { DEFAULT_LOCALE, type Locale } from '../../../i18n/locales';
import { DEFAULT_UNIT_SYSTEM, type UnitSystem } from '../../../units/unitSystem';
import type { AtlasLookReading, ExposeAtlasLook } from '../atlasLook';
import type { AtlasLayerReading, AtlasMarker, ExposeAtlasLayer } from '../atlasMarkers';
import type { SceneTarget } from '../camera';
import type { Coordinates } from '../../../api/contract';
import type {
	CameraReading,
	ExposeCameraReading,
	ExposeGlobePosition,
	GlobePosition
} from '../cameraReading';
import { CameraDirector, RESET_FLIGHT_SECONDS, type CameraOutcome } from '../choreography';
import type { GlobeScene, RefitResult } from '../GlobeScene';
import { FailedLayerRemoval } from '../failedLayerRemoval';
import type { LookState } from '../glidePath';
import type { ExposeGroundMark, GroundListener, GroundMarkReading } from '../ground';
import { ImageryMonitor } from '../imageryMonitor';
import type { MarkerActivation } from '../markerActivation';
import { SENTINEL2_ASSET_ID, createBaseLayer, type ImageryMode } from '../imagery';
import {
	createMountainCamera,
	type MountainCamera,
	type MountainPlacement,
	type ResetResult
} from '../mountainCamera';
import { OrientationTracker, type ViewOrientation } from '../orientationTracker';
import { isLookAtOffset } from '../resetPose';
import type { ScaleReading } from '../scaleBar';
import { ScaleTracker } from '../scaleTracker';
import { SightingTracker } from '../sightingTracker';
import { viewCentreX, type StageSize } from '../stageFrame';
import {
	nearFrame,
	type NearbySighting,
	type SightedSummit,
	type SightingRequest,
	type SummitSightings
} from '../summitSighting';
import { SummitSprites } from '../summitSprites';
import { createTerrainCameraSession, type TerrainCameraSession } from '../terrainCamera';
import { globeLook, motionPreference, type MotionPreference } from '../transitionPlan';
import {
	VIEWER_OPTIONS,
	avoidMsaaFlicker,
	disableEntityPicking,
	enableTrackpadPinchZoom
} from '../viewerOptions';
import { ZOOM_FLIGHT_SECONDS, type ZoomDirection, type ZoomResult } from '../zoomStep';
import { releaseBestEffort } from '../../releaseBestEffort';
import { stageBoxes, watchPanels } from '../../stageBoxes';
import { viewMotion } from '../../ViewMotion';
import { AtlasLook } from './AtlasLook';
import { AtlasMarkers } from './AtlasMarkers';
import { AtlasPicker } from './AtlasPicker';
import type { CesiumModule } from './CesiumModule';
import { GroundMark } from './GroundMark';
import { GroundPicker } from './GroundPicker';
import { createCesiumTerrainSource } from './cesiumTerrain';
import { onGround } from './onGround';
import { SummitMarkers } from './SummitMarkers';
import { ViewerCameraFlight } from './ViewerCameraFlight';
import { ViewerOrbit } from './ViewerOrbit';
import { ViewerSummitOrbit } from './ViewerSummitOrbit';
import { ViewerRenderRequests } from './ViewerRenderRequests';
import { ViewerResolution } from './ViewerResolution';
import { ViewSampler } from './ViewSampler';
import { createSkyBox } from './skyBox';

// Versioned by next.config.ts; the fallback only serves unit tests, which load no Cesium file.
export const CESIUM_BASE_URL = process.env.NEXT_PUBLIC_CESIUM_BASE_URL ?? '/cesium/';

const CLEANUP_OWNER = 'Cesium scene';
const WIDGETS_STYLESHEET_ID = 'cesium-widgets-stylesheet';
const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const CAMERA_MOVE_EPSILON_METERS = 0.5;
const CAMERA_TURN_EPSILON = 1e-5;

export interface CesiumSceneConfig {
	ionToken: string;
	imageryMode: ImageryMode;
	exposeCameraReading?: ExposeCameraReading;
	exposeGlobePosition?: ExposeGlobePosition;
	exposeAtlasLayer?: ExposeAtlasLayer;
	exposeAtlasLook?: ExposeAtlasLook;
	exposeGroundMark?: ExposeGroundMark;
}

interface ViewReadyWaiter {
	settle(): void;
}

interface SceneParts {
	cesium: CesiumModule;
	viewer: Viewer;
	terrainProvider: TerrainProvider;
	imagery: ImageryMonitor;
	failedBaseLayer: FailedLayerRemoval<unknown> | undefined;
	container: HTMLElement;
}

/**
 * How long finer tiles may hold back a view whose ground is already drawn, the same a map gives its
 * optional layers. Without it, one slow tile would keep a usable globe covered.
 */
const REFINEMENT_GRACE_MS = 4_000;
const GROUND_SHARE = 0.7;

const noop = () => {};

// Publishes within the frame that took the reading, which is what keeps an overlay on its summit.
const runNow = (work: () => void) => {
	work();
	return noop;
};

export class CesiumGlobeScene implements GlobeScene {
	private readonly cesium: CesiumModule;
	private readonly viewer: Viewer;
	private readonly container: HTMLElement;
	private readonly imagery: ImageryMonitor;
	private readonly failedBaseLayer: FailedLayerRemoval<unknown> | undefined;
	private readonly sampler: ViewSampler;
	private readonly flight: ViewerCameraFlight;
	private readonly director: CameraDirector;
	private readonly orbit: ViewerOrbit;
	private readonly summitOrbit: ViewerSummitOrbit;
	private readonly atlasMarkers: AtlasMarkers;
	private readonly atlasPicker: AtlasPicker;
	private readonly atlasLook: AtlasLook;
	private readonly groundPicker: GroundPicker;
	private readonly groundMark: GroundMark;
	private readonly camera: MountainCamera;
	private readonly terrainSession: TerrainCameraSession;
	private readonly reducedMotion: MediaQueryList;
	private stage: StageSize = { width: 0, height: 0 };
	private units: UnitSystem = DEFAULT_UNIT_SYSTEM;
	private locale: Locale = DEFAULT_LOCALE;
	private scaleTracker: ScaleTracker | undefined;
	private releaseOrientation: () => void = noop;
	private releaseScale: () => void = noop;
	private releaseSightings: () => void = noop;
	private releaseCameraReading: () => void = noop;
	private releaseGlobePosition: () => void = noop;
	private releaseAtlasLayer: () => void = noop;
	private releaseAtlasLook: () => void = noop;
	private releaseGroundMarkReading: () => void = noop;
	private releaseInteraction: () => void = noop;
	private releaseFailure: () => void = noop;
	private releaseViewMotion: () => void = noop;
	private flightListener: ((flying: boolean) => void) | undefined;
	private viewReadyWaiter: ViewReadyWaiter | undefined;
	/** An overview flight is in the air and gives way to the reader's first touch of the globe. */
	private yieldingFlight = false;
	private readonly summitMarkers: SummitMarkers;
	private readonly resolution: ViewerResolution;
	private readonly renderRequests: ViewerRenderRequests;
	private destroyed = false;

	static async create(
		container: HTMLElement,
		{
			ionToken,
			imageryMode,
			exposeCameraReading,
			exposeGlobePosition,
			exposeAtlasLayer,
			exposeAtlasLook,
			exposeGroundMark
		}: CesiumSceneConfig,
		signal: AbortSignal
	): Promise<CesiumGlobeScene> {
		// Cesium reads the base URL lazily, so it must be set before the module is first used.
		(window as Window & { CESIUM_BASE_URL?: string }).CESIUM_BASE_URL = CESIUM_BASE_URL;

		const [cesium] = await Promise.all([import('./cesiumRuntime'), ensureWidgetStyles()]);
		signal.throwIfAborted();

		cesium.Ion.defaultAccessToken = ionToken;

		const terrainProvider = await cesium.createWorldTerrainAsync();
		signal.throwIfAborted();

		const baseLayer = createBaseLayer(imageryMode, {
			sentinel2: () =>
				cesium.ImageryLayer.fromProviderAsync(
					cesium.IonImageryProvider.fromAssetId(SENTINEL2_ASSET_ID)
				),
			world: () => cesium.ImageryLayer.fromWorldImagery({})
		});
		const failedBaseLayer = baseLayer ? new FailedLayerRemoval(baseLayer) : undefined;
		const imagery = new ImageryMonitor(baseLayer, {
			onDegraded: () => console.warn('Base imagery degraded; the scene continues without it.'),
			onLayerFailed: () => failedBaseLayer?.layerFailed()
		});

		let viewer: Viewer;
		try {
			viewer = new cesium.Viewer(container, {
				terrainProvider,
				baseLayer,
				skyBox: createSkyBox(cesium),
				...VIEWER_OPTIONS
			});
		} catch (error) {
			releaseBestEffort(CLEANUP_OWNER, [
				['imagery monitor', () => imagery.release()],
				['failed layer removal', () => failedBaseLayer?.release()],
				[
					'base layer',
					() => {
						if (baseLayer && !baseLayer.isDestroyed()) {
							baseLayer.destroy();
						}
					}
				],
				// A failed constructor can leave its half-built DOM behind.
				[
					'partial viewer DOM',
					() => {
						container.querySelector(':scope > .cesium-viewer')?.remove();
						container.querySelector(':scope > .cesium-widget')?.remove();
					}
				]
			]);
			throw error;
		}

		let scene: CesiumGlobeScene | undefined;
		try {
			failedBaseLayer?.attach(viewer.scene.imageryLayers);
			disableEntityPicking(viewer, cesium.ScreenSpaceEventType);
			// The credits must stay readable, so surfaces laid over the stage treat them as a control.
			viewer.bottomContainer.setAttribute('data-stage-obstacle', '');
			enableTrackpadPinchZoom(viewer.scene.screenSpaceCameraController, cesium);
			avoidMsaaFlicker(viewer.scene);

			const built = new CesiumGlobeScene({
				cesium,
				viewer,
				terrainProvider,
				imagery,
				failedBaseLayer,
				container
			});
			scene = built;
			// The diagnostic reads mid-flight too: it observes the scene, it does not gate an edit.
			built.releaseCameraReading = exposeCameraReading?.(() => built.sampleCamera()) ?? noop;
			built.releaseGlobePosition = exposeGlobePosition?.(() => built.globePosition()) ?? noop;
			built.releaseAtlasLayer = exposeAtlasLayer?.(() => built.readAtlasLayer()) ?? noop;
			built.releaseAtlasLook = exposeAtlasLook?.(() => built.readAtlasLook()) ?? noop;
			built.releaseGroundMarkReading = exposeGroundMark?.(() => built.readGroundMark()) ?? noop;
		} catch (error) {
			if (scene) {
				scene.destroy();
			} else {
				// The viewer owns the base layer once constructed and destroys it with itself.
				releaseBestEffort(CLEANUP_OWNER, [
					['imagery monitor', () => imagery.release()],
					['failed layer removal', () => failedBaseLayer?.release()],
					['viewer', () => viewer.destroy()]
				]);
			}
			throw error;
		}

		return scene;
	}

	private constructor({
		cesium,
		viewer,
		terrainProvider,
		imagery,
		failedBaseLayer,
		container
	}: SceneParts) {
		this.cesium = cesium;
		this.viewer = viewer;
		this.container = container;
		this.imagery = imagery;
		this.failedBaseLayer = failedBaseLayer;
		this.reducedMotion = window.matchMedia(REDUCED_MOTION_QUERY);
		// Before any entity exists, so none is drawn late.
		this.renderRequests = new ViewerRenderRequests(viewer);
		// Before any marker is drawn, so every sprite is made for the density the stage renders at.
		this.resolution = new ViewerResolution(viewer);
		this.sampler = new ViewSampler(cesium, viewer, () => viewCentreX(this.measureStage()));
		this.flight = new ViewerCameraFlight(cesium, viewer, this.sampler, () => this.measureStage());
		this.terrainSession = createTerrainCameraSession();
		this.orbit = new ViewerOrbit(cesium, viewer, () => this.canOrbit());
		this.summitOrbit = new ViewerSummitOrbit(
			cesium,
			viewer,
			() => this.canOrbit() && !this.director.busy()
		);
		// One cache for the summit and the atlas: neither draws the same image twice.
		const sprites = new SummitSprites();
		this.atlasMarkers = new AtlasMarkers(cesium, viewer, {
			listen: (onChange) => this.listenForViewChanges(onChange),
			project: (position, result) =>
				cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene, position, result),
			sprites,
			refreshed: () => this.atlasPicker.refreshed(),
			reserved: () => stageBoxes(container)
		});
		this.atlasPicker = new AtlasPicker(cesium, viewer.scene.canvas, this.atlasMarkers);
		this.atlasLook = new AtlasLook(viewer.scene, {
			reducedMotion: () => this.reducedMotion.matches
		});
		this.groundPicker = new GroundPicker(cesium, viewer.scene.canvas, {
			placeAt: ({ x, y }) => this.sampler.placeAt(x, y),
			watchView: (onChange) => this.listenForViewChanges(onChange, 'preUpdate', false)
		});
		this.groundMark = new GroundMark(cesium, viewer);

		const markers = new SummitMarkers(cesium, viewer, sprites, () => this.placeSign());
		this.summitMarkers = markers;
		const releases = [
			watchPanels(container, () => {
				this.placeSign();
				this.atlasMarkers.relayout();
			}),
			this.listenForViewChanges(() => viewMotion.moved(), 'postRender', false),
			// Finer terrain moves the ground the sign stands on, so it is placed again as tiles arrive.
			this.listenForViewChanges(() => this.placeSign(), 'postRender')
		];
		this.releaseViewMotion = () => {
			for (const release of releases) {
				release();
			}
			viewMotion.sign = [];
		};
		this.resolution.listen(() => {
			markers.redrawForDensity();
			this.atlasMarkers.redrawForDensity();
			this.groundMark.redrawForDensity();
		});
		const terrain = createCesiumTerrainSource(cesium, terrainProvider);
		this.director = new CameraDirector(this.flight, markers, {
			cameraHeight: () => viewer.camera.positionCartographic.height,
			motion: () => this.motion(),
			onBusyChange: (busy) => {
				if (!this.destroyed) {
					this.flightListener?.(busy);
				}
			}
		});

		this.camera = createMountainCamera({
			resolvePose: (target, size) =>
				this.terrainSession.resolve({
					slug: target.slug,
					latitude: target.latitude,
					longitude: target.longitude,
					elevationMeters: target.elevationMeters,
					stageWidth: size.width,
					stageHeight: size.height,
					terrain,
					camera: target.camera
				}),
			measure: () => this.measureStage(),
			reducedMotion: () => this.reducedMotion.matches,
			director: this.director,
			markers,
			isAtPose: (target, offset) => {
				const look = this.flight.look();
				return look !== undefined && isLookAtOffset(look, target, offset);
			},
			hasMovedFrom: (target, offset) => {
				const look = this.flight.look();
				return look !== undefined && !isLookAtOffset(look, target, offset, { framing: false });
			}
		});
	}

	prepareReveal(target: SceneTarget): boolean {
		if (this.destroyed || this.motion() === 'direct') {
			return false;
		}

		return this.flight.applyLook(
			globeLook({
				latitude: target.latitude,
				longitude: target.longitude,
				altitudeMeters: target.elevationMeters
			})
		);
	}

	async showMountain(target: SceneTarget, placement: MountainPlacement): Promise<CameraOutcome> {
		if (this.destroyed) {
			return { status: 'interrupted' };
		}

		this.orbit.stop();
		this.summitOrbit.stop();
		this.yieldingFlight = false;
		const outcome = await this.camera.show(target, placement);
		if (!this.destroyed) {
			this.viewer.resize();
		}

		return outcome;
	}

	clearTarget(): void {
		if (!this.destroyed) {
			this.summitOrbit.stop();
			this.camera.clear();
		}
	}

	// A free look moves as quickly as Reset does. Unlike Reset it does not hold direct input: the
	// reader's first press or wheel on the globe cancels the flight and takes the camera.
	showOverview(look: LookState, animate: boolean): Promise<CameraOutcome> {
		if (this.destroyed) {
			return Promise.resolve({ status: 'interrupted' });
		}

		this.orbit.stop();
		this.summitOrbit.stop();
		this.camera.clear();
		const flying = animate && this.motion() !== 'direct';
		const arrival = new Promise<CameraOutcome>((resolve) => {
			this.director.view(look, flying ? RESET_FLIGHT_SECONDS : 0, resolve);
		});
		this.yieldingFlight = flying && this.director.busy();

		return arrival;
	}

	refitRange(rangeMeters: number): RefitResult {
		if (this.destroyed) {
			return 'unavailable';
		}
		if (this.director.busy()) {
			return 'busy';
		}
		if (!this.flight.setRange(rangeMeters)) {
			return 'unavailable';
		}

		this.orbit.adopt();
		return 'refitted';
	}

	canOrbit(): boolean {
		return !this.destroyed && this.motion() !== 'direct';
	}

	startOrbit(periodSeconds: number, onHalted: () => void): boolean {
		if (this.destroyed || this.director.busy()) {
			return false;
		}
		this.summitOrbit.stop();
		return this.orbit.start(periodSeconds, onHalted);
	}

	stopOrbit(): void {
		this.orbit.stop();
	}

	startMountainOrbit(periodSeconds: number, onHalted: () => void): boolean {
		if (this.destroyed || this.director.busy()) {
			return false;
		}
		const summit = this.camera.presented();
		if (!summit) {
			return false;
		}
		this.orbit.stop();
		return this.summitOrbit.start(summit, periodSeconds, onHalted);
	}

	stopMountainOrbit(): void {
		this.summitOrbit.stop();
	}

	setAtlasMarkers(markers: readonly AtlasMarker[] | undefined): void {
		if (!this.destroyed) {
			this.atlasMarkers.set(markers);
		}
	}

	setAtlasPresentation(active: boolean): void {
		if (!this.destroyed) {
			this.atlasLook.setActive(active);
		}
	}

	highlightAtlasMarker(slug: string | undefined): void {
		if (!this.destroyed) {
			this.atlasMarkers.highlight(slug);
		}
	}

	subscribeMarkerActivation(listener: (activation: MarkerActivation) => void): () => void {
		return this.destroyed ? noop : this.atlasPicker.subscribe(listener);
	}

	subscribeGround(listener: GroundListener): () => void {
		return this.destroyed ? noop : this.groundPicker.subscribe(listener);
	}

	setGroundPicking(picking: boolean): void {
		if (!this.destroyed) {
			this.groundPicker.setPicking(picking);
		}
	}

	groundAtViewCenter(): Coordinates | undefined {
		if (this.destroyed) {
			return undefined;
		}
		const { width, height } = this.sampler.viewport();

		return this.sampler.placeAt((width / 2) * (1 + viewCentreX(this.measureStage())), height / 2);
	}

	showGroundMark(place: Coordinates | undefined): void {
		if (!this.destroyed) {
			this.groundMark.show(place);
		}
	}

	subscribeFlight(listener: (flying: boolean) => void): () => void {
		if (this.destroyed) {
			return noop;
		}
		this.flightListener = listener;

		return () => {
			if (this.flightListener === listener) {
				this.flightListener = undefined;
			}
		};
	}

	// Heard before Cesium's own handlers act on the event, so the orbit never fights a gesture.
	subscribeInteraction(listener: () => void): () => void {
		this.releaseInteraction();
		this.releaseInteraction = noop;
		if (this.destroyed) {
			return noop;
		}

		const canvas = this.viewer.scene.canvas;
		const options = { capture: true, passive: true } as const;
		const onInput = () => {
			this.yieldFlight();
			listener();
		};
		canvas.addEventListener('pointerdown', onInput, options);
		canvas.addEventListener('wheel', onInput, options);
		const release = () => {
			canvas.removeEventListener('pointerdown', onInput, options);
			canvas.removeEventListener('wheel', onInput, options);
		};
		this.releaseInteraction = release;

		return () => {
			release();
			if (this.releaseInteraction === release) {
				this.releaseInteraction = noop;
			}
		};
	}

	whenViewReady(): Promise<void> {
		this.viewReadyWaiter?.settle();

		return new Promise((resolve) => {
			if (this.destroyed) {
				resolve();
				return;
			}

			let graceOver = false;
			const grace = setTimeout(() => {
				graceOver = true;
				this.viewer.scene.requestRender();
			}, REFINEMENT_GRACE_MS);
			const waiter: ViewReadyWaiter = {
				settle: () => {
					clearTimeout(grace);
					removeListener();
					if (this.viewReadyWaiter === waiter) {
						this.viewReadyWaiter = undefined;
					}
					resolve();
				}
			};
			const removeListener = this.viewer.scene.postRender.addEventListener(() => {
				const ready =
					this.viewer.scene.globe.tilesLoaded ||
					(graceOver && this.groundDrawn()) ||
					(this.imagery.degraded && !this.failedBaseLayer?.removed);
				if (ready) {
					waiter.settle();
				}
			});
			this.viewReadyWaiter = waiter;
			// A still scene draws no frame, so a view that is already ready is drawn once to say so.
			this.viewer.scene.requestRender();
		});
	}

	// Some ground, whatever its detail, where the view has it: below the middle, under any skyline. Read
	// from what is being drawn, which Cesium only does once a tile has both its terrain and its imagery.
	private groundDrawn(): boolean {
		const { width, height } = this.sampler.viewport();
		const x = (width / 2) * (1 + viewCentreX(this.measureStage()));

		return this.sampler.placeAt(x, height * GROUND_SHARE) !== undefined;
	}

	updateStage(size: StageSize): void {
		if (this.destroyed) {
			return;
		}

		this.stage = size;
		this.camera.updateStage(size);
		this.scaleTracker?.refresh();
	}

	resetView(): ResetResult {
		if (this.destroyed) {
			return 'unavailable';
		}

		this.orbit.stop();
		this.summitOrbit.stop();
		this.yieldingFlight = false;
		const result = this.camera.reset();
		// Only a flight needs protecting; an instant restore under reduced motion hands input back.
		if (result === 'reset' && this.director.busy()) {
			this.flight.holdInputs();
		}

		return result;
	}

	zoomView(direction: ZoomDirection): ZoomResult {
		if (this.destroyed || this.director.busy()) {
			return 'unavailable';
		}

		this.orbit.stop();
		this.summitOrbit.stop();
		return this.flight.zoom(direction, this.motion() === 'direct' ? 0 : ZOOM_FLIGHT_SECONDS);
	}

	setSummitMarkerVisible(visible: boolean): void {
		if (!this.destroyed) {
			this.summitMarkers.setVisible(visible);
		}
	}

	setUnitSystem(system: UnitSystem): void {
		if (this.destroyed || system === this.units) {
			return;
		}

		this.units = system;
		this.summitMarkers.setUnitSystem(system);
		this.atlasMarkers.setUnitSystem(system);
		// Sampled when its turn comes, so a burst of changes is worded once, in the last unit.
		this.scaleTracker?.refresh();
	}

	setLocale(locale: Locale): void {
		if (this.destroyed || locale === this.locale) {
			return;
		}

		this.locale = locale;
		this.summitMarkers.setLocale(locale);
		this.atlasMarkers.setLocale(locale);
	}

	subscribeOrientation(listener: (orientation: ViewOrientation | undefined) => void): () => void {
		this.releaseOrientation();
		this.releaseOrientation = noop;

		if (this.destroyed) {
			listener(undefined);
			return noop;
		}

		const tracker = new OrientationTracker({
			sample: () => {
				const heading = this.sampler.viewHeading();
				return Number.isFinite(heading) ? { viewHeadingDegrees: heading } : undefined;
			},
			publish: listener,
			listen: (onFrame) => {
				const remove = this.viewer.scene.preUpdate.addEventListener(onFrame);
				return () => {
					remove();
				};
			}
		});
		const release = () => tracker.release();
		this.releaseOrientation = release;

		return () => {
			release();
			if (this.releaseOrientation === release) {
				this.releaseOrientation = noop;
			}
		};
	}

	// Positions are converted once per subscription; each changed view costs a few dot products per
	// summit, on the frame listener the atlas markers and the scale bar already use.
	subscribeSightings(
		request: SightingRequest,
		listener: (sightings: SummitSightings | undefined) => void
	): () => void {
		this.releaseSightings();
		this.releaseSightings = noop;

		if (this.destroyed) {
			listener(undefined);
			return noop;
		}

		const presented = this.summitPosition(request.presented);
		const nearby = request.nearby.map((summit) => ({
			slug: summit.slug,
			position: this.summitPosition(summit)
		}));
		const tracker = new SightingTracker({
			sample: () => {
				if (this.destroyed) {
					return undefined;
				}
				const viewport = this.sampler.viewport();

				return {
					viewport,
					presented: this.sampler.sight(this.whereDrawn(presented)),
					nearby: nearby.map(({ slug, position }) => this.sightNearby(slug, position, viewport))
				};
			},
			publish: listener,
			listen: (onChange) => this.listenForViewChanges(onChange, 'postRender'),
			schedule: runNow
		});
		const release = () => tracker.release();
		this.releaseSightings = release;

		return () => {
			release();
			if (this.releaseSightings === release) {
				this.releaseSightings = noop;
			}
		};
	}

	subscribeScale(listener: (reading: ScaleReading | undefined) => void): () => void {
		this.releaseScale();
		this.releaseScale = noop;
		this.scaleTracker = undefined;

		if (this.destroyed) {
			listener(undefined);
			return noop;
		}

		const tracker = new ScaleTracker({
			sample: () => this.sampler.groundScale(this.units),
			publish: listener,
			listen: (onChange) => this.listenForViewChanges(onChange)
		});
		const release = () => {
			tracker.release();
			if (this.scaleTracker === tracker) {
				this.scaleTracker = undefined;
			}
		};
		this.scaleTracker = tracker;
		this.releaseScale = release;

		return () => {
			release();
			if (this.releaseScale === release) {
				this.releaseScale = noop;
			}
		};
	}

	subscribeImageryHealth(listener: (degraded: boolean) => void): () => void {
		return this.imagery.subscribe(listener);
	}

	// Cesium stops its render loop at the first error. The report leaves the frame that failed
	// first, so the owner can destroy the Viewer without tearing it down from inside its own render.
	subscribeFailure(listener: (error: unknown) => void): () => void {
		this.releaseFailure();
		this.releaseFailure = noop;
		if (this.destroyed) {
			return noop;
		}

		let live = true;
		const removeListener = this.viewer.scene.renderError.addEventListener((_scene, error) => {
			if (!live) {
				return;
			}
			live = false;
			queueMicrotask(() => {
				if (!this.destroyed) {
					listener(error);
				}
			});
		});
		const release = () => {
			live = false;
			removeListener();
		};
		this.releaseFailure = release;

		return () => {
			release();
			if (this.releaseFailure === release) {
				this.releaseFailure = noop;
			}
		};
	}

	readCamera(): CameraReading | undefined {
		return this.director.busy() ? undefined : this.sampleCamera();
	}

	destroy(): void {
		if (this.destroyed) {
			return;
		}
		this.destroyed = true;

		const releaseCameraReading = this.releaseCameraReading;
		const releaseGlobePosition = this.releaseGlobePosition;
		const releaseAtlasLayer = this.releaseAtlasLayer;
		const releaseAtlasLook = this.releaseAtlasLook;
		const releaseGroundMarkReading = this.releaseGroundMarkReading;
		const releaseInteraction = this.releaseInteraction;
		const releaseFailure = this.releaseFailure;
		const releaseOrientation = this.releaseOrientation;
		const releaseScale = this.releaseScale;
		const releaseSightings = this.releaseSightings;
		this.releaseCameraReading = noop;
		this.releaseGlobePosition = noop;
		this.releaseAtlasLayer = noop;
		this.releaseAtlasLook = noop;
		this.releaseGroundMarkReading = noop;
		this.releaseInteraction = noop;
		this.releaseFailure = noop;
		this.releaseOrientation = noop;
		this.releaseScale = noop;
		this.releaseSightings = noop;

		// One failing disposer must not strand the resources after it, and the Viewer goes last.
		releaseBestEffort(CLEANUP_OWNER, [
			['camera reading', releaseCameraReading],
			['globe position', releaseGlobePosition],
			['atlas layer reading', releaseAtlasLayer],
			['atlas look reading', releaseAtlasLook],
			['ground mark reading', releaseGroundMarkReading],
			['interaction listeners', releaseInteraction],
			['render failure listener', releaseFailure],
			// Early, so the teardown that follows asks for no frame.
			['view motion', () => this.releaseViewMotion()],
			['render requests', () => this.renderRequests.release()],
			['orbit', () => this.orbit.stop()],
			['mountain orbit', () => this.summitOrbit.stop()],
			['view-ready waiter', () => this.viewReadyWaiter?.settle()],
			['imagery monitor', () => this.imagery.release()],
			['failed layer removal', () => this.failedBaseLayer?.release()],
			['orientation tracker', releaseOrientation],
			['scale tracker', releaseScale],
			['sighting tracker', releaseSightings],
			['render resolution', () => this.resolution.release()],
			['atlas look', () => this.atlasLook.release()],
			['atlas picker', () => this.atlasPicker.release()],
			['ground picker', () => this.groundPicker.release()],
			['ground mark', () => this.groundMark.release()],
			['atlas markers', () => this.atlasMarkers.release()],
			['summit markers', () => this.summitMarkers.hide()],
			['camera', () => this.camera.stop()],
			['camera flight', () => this.flight.release()],
			[
				'viewer',
				() => {
					if (!this.viewer.isDestroyed()) {
						this.viewer.destroy();
					}
				}
			]
		]);
	}

	// Cancelled before Cesium's own handlers see the event, so the gesture starts from where the
	// flight had reached and nothing flies on under the reader's hand.
	private yieldFlight(): void {
		if (this.yieldingFlight && this.director.busy()) {
			this.director.release();
		}
		this.yieldingFlight = false;
	}

	private sampleCamera(): CameraReading | undefined {
		return this.destroyed ? undefined : this.flight.cameraReading();
	}

	private readAtlasLayer(): AtlasLayerReading | undefined {
		return this.destroyed ? undefined : this.atlasMarkers.read();
	}

	private readAtlasLook(): AtlasLookReading | undefined {
		return this.destroyed ? undefined : this.atlasLook.read();
	}

	// Diagnostic only: where the mark's place falls on the canvas now.
	private readGroundMark(): GroundMarkReading | undefined {
		const place = this.destroyed ? undefined : this.groundMark.shown;
		if (!place) {
			return undefined;
		}
		const { Cartesian3, Cartographic, SceneTransforms } = this.cesium;
		const { scene } = this.viewer;
		const height =
			scene.globe.getHeight(Cartographic.fromDegrees(place.longitude, place.latitude)) ?? 0;
		const projected = SceneTransforms.worldToWindowCoordinates(
			scene,
			Cartesian3.fromDegrees(place.longitude, place.latitude, height)
		);

		return { ...place, window: projected && { x: projected.x, y: projected.y } };
	}

	private globePosition(): GlobePosition | undefined {
		if (this.destroyed) {
			return undefined;
		}
		const { Math: CesiumMath } = this.cesium;
		const { positionCartographic, positionWC } = this.viewer.camera;

		return {
			latitude: CesiumMath.toDegrees(positionCartographic.latitude),
			longitude: CesiumMath.toDegrees(positionCartographic.longitude),
			heightMeters: positionCartographic.height,
			distanceFromCenterMeters: this.cesium.Cartesian3.magnitude(positionWC),
			orbiting: this.orbit.running
		};
	}

	// Whether the globe or terrain hides a summit is worked out only where it matters, for one in or
	// near the frame: a ray against the loaded terrain is the dearest part of a sighting. Only a
	// hidden one needs its bearing, a few more dot products.
	private sightNearby(
		slug: string,
		position: Cartesian3Value,
		viewport: StageSize
	): NearbySighting {
		const sighting = this.sampler.sight(this.whereDrawn(position));
		const concealed = nearFrame(sighting, viewport)
			? this.sampler.concealment(position)
			: undefined;
		if (!concealed) {
			return { slug, sighting };
		}

		return { slug, sighting, concealed, bearing: this.sampler.sightBearing(position) };
	}

	private summitPosition({ longitude, latitude, elevationMeters }: SightedSummit): Cartesian3Value {
		return this.cesium.Cartesian3.fromDegrees(longitude, latitude, elevationMeters);
	}

	// What stands around the summit keeps clear of its mark, so it is read where the mark is drawn.
	private whereDrawn(position: Cartesian3Value): Cartesian3Value {
		return onGround(this.cesium, this.viewer.scene.globe, position);
	}

	// The sign gives way to the controls and panels, and the page's title in turn to the sign.
	private placeSign(): void {
		if (!this.destroyed) {
			viewMotion.sign = this.summitMarkers.giveWay(stageBoxes(this.container));
		}
	}

	private motion(): MotionPreference {
		return motionPreference(this.reducedMotion.matches);
	}

	private measureStage(): StageSize {
		if (this.stage.width > 0 && this.stage.height > 0) {
			return this.stage;
		}

		return { width: this.container.clientWidth, height: this.container.clientHeight };
	}

	// `postRender` reports a view once it is drawn, with the camera where the frame left it, for work
	// that must land in the same paint as the globe, as overlays anchored to a point on it.
	private listenForViewChanges(
		onChange: () => void,
		phase: 'preUpdate' | 'postRender' = 'preUpdate',
		onTiles = true
	): () => void {
		const { Cartesian3 } = this.cesium;
		const { camera, scene } = this.viewer;
		const position = Cartesian3.clone(camera.positionWC);
		const direction = Cartesian3.clone(camera.directionWC);
		let width = scene.canvas.clientWidth;
		let height = scene.canvas.clientHeight;

		const removeFrame = scene[phase].addEventListener(() => {
			const resized = scene.canvas.clientWidth !== width || scene.canvas.clientHeight !== height;
			const moved = !Cartesian3.equalsEpsilon(
				camera.positionWC,
				position,
				0,
				CAMERA_MOVE_EPSILON_METERS
			);
			const turned = !Cartesian3.equalsEpsilon(
				camera.directionWC,
				direction,
				CAMERA_TURN_EPSILON,
				0
			);
			if (!resized && !moved && !turned) {
				return;
			}

			width = scene.canvas.clientWidth;
			height = scene.canvas.clientHeight;
			Cartesian3.clone(camera.positionWC, position);
			Cartesian3.clone(camera.directionWC, direction);
			onChange();
		});
		const removeTiles = onTiles
			? scene.globe.tileLoadProgressEvent.addEventListener((pending) => {
					if (pending === 0) {
						onChange();
					}
				})
			: noop;

		return () => {
			removeFrame();
			removeTiles();
		};
	}
}

function ensureWidgetStyles(): Promise<void> {
	const existing = document.getElementById(WIDGETS_STYLESHEET_ID);
	const link = existing instanceof HTMLLinkElement ? existing : createWidgetsStylesheetLink();

	if (link.sheet) {
		return Promise.resolve();
	}

	return new Promise((resolve, reject) => {
		link.addEventListener('load', () => resolve(), { once: true });
		link.addEventListener(
			'error',
			() => {
				// Removed so a later create can retry instead of waiting on a dead link.
				link.remove();
				reject(new Error(`Cesium widgets stylesheet failed to load from ${link.href}.`));
			},
			{ once: true }
		);
	});
}

function createWidgetsStylesheetLink(): HTMLLinkElement {
	const link = document.createElement('link');
	link.id = WIDGETS_STYLESHEET_ID;
	link.rel = 'stylesheet';
	link.href = `${CESIUM_BASE_URL}Widgets/widgets.css`;
	document.head.append(link);

	return link;
}
