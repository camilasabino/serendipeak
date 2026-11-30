import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import type { UnitSystem } from '../units/unitSystem';
import {
	sameTopoSummit,
	type CreateTopoMapScene,
	type MapPoint,
	type TopoMapScene,
	type TopoSummit,
	type TopoZoomDirection
} from './TopoMapScene';

export type TopoMapStatus = 'loading' | 'ready' | 'failed';

export interface TopoMapSessionOptions {
	container: HTMLElement;
	summit: TopoSummit;
	unitSystem: UnitSystem;
	createScene: CreateTopoMapScene;
	onStatus: (status: TopoMapStatus) => void;
}

const NOTHING_OCCUPIED: readonly ScreenBox[] = [];

/**
 * One attempt at showing the map in a container, from creating the scene to disposing of it. A scene
 * that arrives after dispose() is destroyed at once, so a quick switch back to the 3D stage, a
 * navigation or a Strict Mode remount never leaves a second renderer behind. A failed scene is
 * destroyed too, releasing its WebGL context; trying again takes a new session.
 *
 * It is also the map's view for marks laid over it: they read where places fall through it, and
 * hear from it whenever that changes, including when the scene first becomes available.
 */
export class TopoMapSession {
	private readonly abort = new AbortController();
	private readonly onStatus: (status: TopoMapStatus) => void;
	private readonly viewListeners = new Set<() => void>();
	private scene: TopoMapScene | undefined;
	private summit: TopoSummit;
	private summitShown = true;
	private neighbours: readonly NearbyMountain[] = [];
	private oneFinger = false;
	private unitSystem: UnitSystem;
	private status: TopoMapStatus = 'loading';

	constructor({ container, summit, unitSystem, createScene, onStatus }: TopoMapSessionOptions) {
		this.summit = summit;
		this.unitSystem = unitSystem;
		this.onStatus = onStatus;
		void this.start(container, createScene);
	}

	setSummit(summit: TopoSummit): void {
		if (sameTopoSummit(this.summit, summit)) {
			return;
		}
		this.summit = summit;
		this.scene?.setSummit(summit);
	}

	setSummitShown(shown: boolean): void {
		if (this.summitShown === shown) {
			return;
		}
		this.summitShown = shown;
		this.scene?.setSummitShown(shown);
	}

	setUnitSystem(system: UnitSystem): void {
		if (this.unitSystem === system) {
			return;
		}
		this.unitSystem = system;
		this.scene?.setUnitSystem(system);
	}

	setOneFingerPan(enabled: boolean): void {
		if (this.oneFinger === enabled) {
			return;
		}
		this.oneFinger = enabled;
		this.scene?.setOneFingerPan(enabled);
	}

	setNeighbours(neighbours: readonly NearbyMountain[]): void {
		if (sameNeighbours(this.neighbours, neighbours)) {
			return;
		}
		this.neighbours = neighbours;
		this.scene?.setNeighbours(neighbours);
	}

	/** False while there is no scene to ask. */
	canViewSurroundings(): boolean {
		return this.scene?.canViewSurroundings() ?? false;
	}

	viewSurroundings(): void {
		this.scene?.viewSurroundings();
	}

	returnToSummit(): void {
		this.scene?.returnToSummit();
	}

	zoom(direction: TopoZoomDirection): void {
		this.scene?.zoom(direction);
	}

	/** Undefined while there is no scene to ask. */
	project(latitude: number, longitude: number): MapPoint | undefined {
		return this.scene?.project(latitude, longitude);
	}

	size(): { width: number; height: number } | undefined {
		return this.scene?.size();
	}

	occupied(): readonly ScreenBox[] {
		return this.scene?.occupied() ?? NOTHING_OCCUPIED;
	}

	subscribeView(listener: () => void): () => void {
		this.viewListeners.add(listener);

		return () => this.viewListeners.delete(listener);
	}

	dispose(): void {
		this.abort.abort();
		this.viewListeners.clear();
		this.releaseScene();
	}

	private async start(container: HTMLElement, createScene: CreateTopoMapScene): Promise<void> {
		const requested = this.summit;
		const requestedUnits = this.unitSystem;
		let scene: TopoMapScene;
		try {
			scene = await createScene({
				container,
				summit: requested,
				unitSystem: requestedUnits,
				signal: this.abort.signal,
				events: {
					onReady: () => this.report('ready'),
					onFailure: (error) => this.fail(error),
					onViewChange: () => this.viewChanged()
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
		if (!sameTopoSummit(requested, this.summit)) {
			scene.setSummit(this.summit);
		}
		if (requestedUnits !== this.unitSystem) {
			scene.setUnitSystem(this.unitSystem);
		}
		if (this.neighbours.length > 0) {
			scene.setNeighbours(this.neighbours);
		}
		if (!this.summitShown) {
			scene.setSummitShown(false);
		}
		if (this.oneFinger) {
			scene.setOneFingerPan(true);
		}
		this.viewChanged();
	}

	private viewChanged(): void {
		if (this.abort.signal.aborted || this.scene === undefined) {
			return;
		}
		for (const listener of [...this.viewListeners]) {
			listener();
		}
	}

	private fail(error: unknown): void {
		if (this.abort.signal.aborted || this.status === 'failed') {
			return;
		}
		console.error('The topographic map failed', error);
		this.releaseScene();
		this.report('failed');
	}

	private report(status: TopoMapStatus): void {
		if (this.abort.signal.aborted || this.status === status || this.status === 'failed') {
			return;
		}
		this.status = status;
		this.onStatus(status);
	}

	private releaseScene(): void {
		const scene = this.scene;
		this.scene = undefined;
		scene?.destroy();
	}
}

function sameNeighbours(a: readonly NearbyMountain[], b: readonly NearbyMountain[]): boolean {
	return (
		a === b ||
		(a.length === b.length &&
			a.every(
				(neighbour, index) =>
					neighbour.slug === b[index]!.slug &&
					neighbour.distanceKm === b[index]!.distanceKm &&
					neighbour.coordinates.latitude === b[index]!.coordinates.latitude &&
					neighbour.coordinates.longitude === b[index]!.coordinates.longitude
			))
	);
}
