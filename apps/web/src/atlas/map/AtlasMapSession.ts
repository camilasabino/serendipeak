import type { Locale } from '../../i18n/locales';
import type { AtlasMarker } from '../../stage/globe/atlasMarkers';
import type { MarkerActivation } from '../../stage/globe/markerActivation';
import type { MapViewport } from '../../topo/summitView';
import type { TopoZoomDirection } from '../../topo/TopoMapScene';
import type { TopoMapStatus } from '../../topo/TopoMapSession';
import type { UnitSystem } from '../../units/unitSystem';
import { expansionCamera } from './atlasClusters';
import { restingCamera, type AtlasCamera } from './atlasMapFraming';
import { reframes, type AtlasFraming, type AtlasMapMemory } from './atlasMapPolicy';
import type { AtlasMapScene, CreateAtlasMapScene } from './AtlasMapScene';

export interface AtlasMapSessionOptions {
	container: HTMLElement;
	createScene: CreateAtlasMapScene;
	memory: AtlasMapMemory;
	framing: AtlasFraming;
	markers: readonly AtlasMarker[];
	unitSystem: UnitSystem;
	locale: Locale;
	onStatus: (status: TopoMapStatus) => void;
	onActivate: (activation: MarkerActivation) => void;
	onViewChange: () => void;
}

/**
 * One attempt at showing the atlas map in a container, from creating the scene to disposing of it. A
 * scene that arrives after dispose() is destroyed at once, so a quick switch back to the globe, a
 * navigation or a Strict Mode remount never leaves a second renderer behind. A failed scene is
 * destroyed too; trying again takes a new session.
 *
 * It decides where the camera goes: to what the filters frame on a first visit and on a new
 * geographic choice, back to where the reader left it otherwise. A change of the stage's shape is
 * neither: the centre and zoom stay, and the map shows more or less around them.
 */
export class AtlasMapSession {
	private readonly abort = new AbortController();
	private readonly options: AtlasMapSessionOptions;
	private scene: AtlasMapScene | undefined;
	private status: TopoMapStatus = 'loading';
	private framing: AtlasFraming;
	private framed: boolean;
	private markers: readonly AtlasMarker[];
	private unitSystem: UnitSystem;
	private locale: Locale;
	private highlighted: string | undefined;
	private oneFinger = false;

	constructor(options: AtlasMapSessionOptions) {
		this.options = options;
		this.framing = options.framing;
		this.markers = options.markers;
		this.unitSystem = options.unitSystem;
		this.locale = options.locale;
		const left = options.memory.recall();
		this.framed = !left || left.framed || reframes(left, options.framing);
		void this.start(this.framed ? undefined : left?.camera);
	}

	setFraming(framing: AtlasFraming): void {
		const move = reframes({ framing: this.framing, framed: this.framed }, framing);
		this.framing = framing;
		if (move) {
			this.rest('ease');
		}
	}

	setMarkers(markers: readonly AtlasMarker[]): void {
		this.markers = markers;
		this.scene?.setMarkers(markers);
	}

	setUnitSystem(system: UnitSystem): void {
		if (this.unitSystem !== system) {
			this.unitSystem = system;
			this.scene?.setUnitSystem(system);
		}
	}

	setLocale(locale: Locale): void {
		if (this.locale !== locale) {
			this.locale = locale;
			this.scene?.setLocale(locale);
		}
	}

	highlight(slug: string | undefined): void {
		this.highlighted = slug;
		this.scene?.highlight(slug);
	}

	setOneFingerPan(enabled: boolean): void {
		if (this.oneFinger !== enabled) {
			this.oneFinger = enabled;
			this.scene?.setOneFingerPan(enabled);
		}
	}

	zoom(direction: TopoZoomDirection): void {
		if (this.scene) {
			this.framed = false;
			this.scene.zoom(direction);
		}
	}

	/** Back to what the filters frame, or to the whole world. */
	reset(): void {
		this.rest('ease');
	}

	dispose(): void {
		if (this.abort.signal.aborted) {
			return;
		}
		if (this.scene) {
			this.options.memory.remember({
				camera: this.scene.camera(),
				framing: this.framing,
				framed: this.framed
			});
		}
		this.abort.abort();
		this.releaseScene();
	}

	private rest(motion: 'ease' | 'jump'): void {
		this.framed = true;
		if (this.scene) {
			this.scene.moveCamera(restingCamera(this.framing.view, this.scene.size()), motion);
		}
	}

	private expand(members: readonly AtlasMarker[]): void {
		const scene = this.scene;
		const camera = scene && expansionCamera(members, scene.camera().zoom, scene.size());
		if (camera) {
			this.framed = false;
			scene.moveCamera(camera, 'ease');
		}
	}

	private async start(left: AtlasCamera | undefined): Promise<void> {
		const { container, createScene, onActivate, onViewChange } = this.options;
		const camera = left ?? restingCamera(this.framing.view, sizeOf(container));
		const requestedUnits = this.unitSystem;
		const requestedLocale = this.locale;
		const requestedFraming = this.framing;
		let scene: AtlasMapScene;
		try {
			scene = await createScene({
				container,
				camera,
				unitSystem: requestedUnits,
				locale: requestedLocale,
				signal: this.abort.signal,
				events: {
					onReady: () => this.report('ready'),
					onFailure: (error) => this.fail(error),
					onReaderMove: () => {
						this.framed = false;
					},
					onViewChange: () => {
						if (!this.abort.signal.aborted) onViewChange();
					},
					onActivate,
					onExpand: (members) => this.expand(members)
				}
			});
		} catch (error) {
			this.fail(error);
			return;
		}

		if (this.abort.signal.aborted || this.status === 'failed') {
			scene.destroy();
			return;
		}
		this.scene = scene;
		if (requestedFraming !== this.framing && this.framed) {
			this.rest('jump');
		}
		if (requestedUnits !== this.unitSystem) {
			scene.setUnitSystem(this.unitSystem);
		}
		if (requestedLocale !== this.locale) {
			scene.setLocale(this.locale);
		}
		scene.setMarkers(this.markers);
		if (this.highlighted !== undefined) {
			scene.highlight(this.highlighted);
		}
		if (this.oneFinger) {
			scene.setOneFingerPan(true);
		}
	}

	private fail(error: unknown): void {
		if (this.abort.signal.aborted || this.status === 'failed') {
			return;
		}
		console.error('The topographic atlas failed', error);
		this.releaseScene();
		this.report('failed');
	}

	private report(status: TopoMapStatus): void {
		if (this.abort.signal.aborted || this.status === status || this.status === 'failed') {
			return;
		}
		this.status = status;
		this.options.onStatus(status);
	}

	private releaseScene(): void {
		const scene = this.scene;
		this.scene = undefined;
		scene?.destroy();
	}
}

function sizeOf(element: HTMLElement): MapViewport {
	return { width: element.clientWidth, height: element.clientHeight };
}
