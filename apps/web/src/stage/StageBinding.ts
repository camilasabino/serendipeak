import type { Locale } from '../i18n/locales';
import type { UnitSystem } from '../units/unitSystem';
import type { AtlasMarker } from './globe/atlasMarkers';
import type { AtlasView } from './globe/atlasView';
import type { MarkerActivation } from './globe/markerActivation';
import type { SceneTarget } from './globe/camera';
import type { CameraReading } from './globe/cameraReading';
import type { ResetResult } from './globe/mountainCamera';
import { sameStageSize, type StageSize } from './globe/stageFrame';
import type { SightedSummit, SummitSightings } from './globe/summitSighting';
import type { GroundTool } from './GroundInspection';
import type { ZoomDirection, ZoomResult } from './globe/zoomStep';
import { SceneSession, type PresentationObserver, type SceneSessionOptions } from './SceneSession';
import { sceneCanRetry } from './experience';
import type { SceneStore } from './SceneStore';

export interface StageElements {
	viewport: HTMLElement;
}

export type CreateScene = SceneSessionOptions['createScene'];

export type SceneFactory = (elements: StageElements) => CreateScene;

export interface StageBindingOptions {
	viewport: HTMLElement;
	/** Laid out over the part of the viewport that neither the floating sheet nor the top controls cover. */
	clearArea?: HTMLElement;
	store: SceneStore;
	ionToken: string | undefined;
	createScene: CreateScene;
	target: SceneTarget | undefined;
	atlas?: AtlasView;
	markers?: readonly AtlasMarker[];
	/** Whether the presented mountain's summit marker is drawn; it is unless told otherwise. */
	summitMarkerVisible?: boolean;
	/** Whether another view is drawn over the stage; none is unless told otherwise. */
	covered?: boolean;
	/** The summits near the presented mountain, followed once it is presented. */
	nearbySummits?: readonly SightedSummit[];
	unitSystem?: UnitSystem;
	locale?: Locale;
	onError?: (error: unknown) => void;
	observer?: PresentationObserver;
	onMarkerActivate?: (activation: MarkerActivation) => void;
	onSightings?: (sightings: SummitSightings | undefined) => void;
	/** Point info, attached to whichever scene the binding holds. */
	ground?: GroundTool;
	/** The stage changed shape after it was first measured. */
	onStageResize?: () => void;
}

function reportInitializationFailure(error: unknown): void {
	console.error('Cesium scene failed', error);
}

export class StageBinding {
	private session: SceneSession;
	private readonly observer: ResizeObserver;
	private target: SceneTarget | undefined;
	private atlas: AtlasView | undefined;
	private markers: readonly AtlasMarker[] | undefined;
	private unitSystem: UnitSystem | undefined;
	private locale: Locale | undefined;
	private summitMarkerVisible: boolean;
	private covered: boolean;
	private nearbySummits: readonly SightedSummit[];
	private published: StageSize | undefined;
	private disposed = false;

	constructor(private readonly options: StageBindingOptions) {
		this.target = options.target;
		this.atlas = options.atlas;
		this.markers = options.markers;
		this.unitSystem = options.unitSystem;
		this.locale = options.locale;
		this.summitMarkerVisible = options.summitMarkerVisible ?? true;
		this.nearbySummits = options.nearbySummits ?? [];
		this.covered = options.covered ?? false;
		this.session = this.openSession();
		this.present();

		this.observer = new ResizeObserver(() => this.publishSize());
		this.observer.observe(options.viewport);
		if (options.clearArea) {
			this.observer.observe(options.clearArea);
		}
	}

	setTarget(target: SceneTarget | undefined): void {
		if (this.disposed) {
			return;
		}
		this.target = target;
		this.session.setTarget(target);
	}

	setAtlas(atlas: AtlasView | undefined): void {
		if (this.disposed) {
			return;
		}
		this.atlas = atlas;
		this.session.setAtlas(atlas);
	}

	setAtlasMarkers(markers: readonly AtlasMarker[] | undefined): void {
		if (this.disposed) {
			return;
		}
		this.markers = markers;
		this.session.setAtlasMarkers(markers);
	}

	setSummitMarkerVisible(visible: boolean): void {
		if (this.disposed) {
			return;
		}
		this.summitMarkerVisible = visible;
		this.session.setSummitMarkerVisible(visible);
	}

	setCovered(covered: boolean): void {
		if (this.disposed) {
			return;
		}
		this.covered = covered;
		this.session.setCovered(covered);
	}

	setNearbySummits(summits: readonly SightedSummit[]): void {
		if (this.disposed) {
			return;
		}
		this.nearbySummits = summits;
		this.session.setNearbySummits(summits);
	}

	setUnitSystem(system: UnitSystem): void {
		if (this.disposed) {
			return;
		}
		this.unitSystem = system;
		this.session.setUnitSystem(system);
	}

	setLocale(locale: Locale): void {
		if (this.disposed) {
			return;
		}
		this.locale = locale;
		this.session.setLocale(locale);
	}

	highlightMarker(slug: string | undefined): void {
		if (!this.disposed) {
			this.session.highlightMarker(slug);
		}
	}

	resetView(): ResetResult {
		return this.disposed ? 'unavailable' : this.session.resetView();
	}

	zoomView(direction: ZoomDirection): ZoomResult {
		return this.disposed ? 'unavailable' : this.session.zoomView(direction);
	}

	toggleRotation(): void {
		if (!this.disposed) {
			this.session.toggleRotation();
		}
	}

	toggleMountainOrbit(): void {
		if (!this.disposed) {
			this.session.toggleMountainOrbit();
		}
	}

	readCamera(): CameraReading | undefined {
		return this.disposed ? undefined : this.session.readCamera();
	}

	// The failed session is stopped before its replacement exists, so one binding never owns two.
	retry(): void {
		if (this.disposed || !sceneCanRetry(this.options.store.getSnapshot().state)) {
			return;
		}
		this.session.stop();
		this.session = this.openSession();
		this.present();
	}

	dispose(): void {
		if (this.disposed) {
			return;
		}
		this.disposed = true;
		this.observer.disconnect();
		this.session.stop();
	}

	private openSession(): SceneSession {
		const {
			store,
			ionToken,
			createScene,
			onError,
			observer,
			onMarkerActivate,
			onSightings,
			ground
		} = this.options;
		const session = new SceneSession({
			ionToken,
			createScene,
			store,
			onError: onError ?? reportInitializationFailure,
			observer,
			onMarkerActivate,
			onSightings,
			ground
		});
		const { state } = store.getSnapshot();
		if (state.status === 'failed' && state.failure === 'missing-token') {
			console.error(state.message);
		}

		return session;
	}

	private present(): void {
		this.published = undefined;
		this.publishSize();
		if (this.unitSystem) {
			this.session.setUnitSystem(this.unitSystem);
		}
		if (this.locale) {
			this.session.setLocale(this.locale);
		}
		this.session.setSummitMarkerVisible(this.summitMarkerVisible);
		this.session.setNearbySummits(this.nearbySummits);
		this.session.setCovered(this.covered);
		this.session.setAtlas(this.atlas);
		this.session.setAtlasMarkers(this.markers);
		this.session.setTarget(this.target);
	}

	private publishSize(): void {
		if (this.disposed) {
			return;
		}

		const { viewport, clearArea, onStageResize } = this.options;
		const { clientWidth: width, clientHeight: height } = viewport;
		const size: StageSize = {
			width,
			height,
			...(clearArea && {
				coverRight: width - clearArea.offsetLeft - clearArea.offsetWidth,
				controlsBottom: clearArea.offsetTop
			})
		};
		const previous = this.published;
		if (previous && sameStageSize(previous, size)) {
			return;
		}
		this.published = size;
		this.session.updateStage(size);
		if (previous && (previous.width !== width || previous.height !== height)) {
			onStageResize?.();
		}
	}
}
