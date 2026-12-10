import type { Coordinates } from '../api/contract';
import type { Locale } from '../i18n/locales';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import type { UnitSystem } from '../units/unitSystem';
import { InspectionElevation } from '../inspection/elevation/InspectionElevation';
import type { TerrainElevationSource } from '../inspection/elevation/TerrainElevationSource';
import { markerOf, selectedPlace } from '../inspection/inspection';
import { normalizeCoordinates } from '../inspection/coordinates';
import { drawingOf, isPicking } from './measurement';
import { PlaceContextMenu } from '../inspection/PlaceContextMenu';
import { PlaceInspection } from '../inspection/PlaceInspection';
import { TopoMeasurement } from './TopoMeasurement';
import {
	sameTopoPlace,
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
	locale: Locale;
	createScene: CreateTopoMapScene;
	elevationSource: TerrainElevationSource;
	onStatus: (status: TopoMapStatus) => void;
}

const NOTHING_OCCUPIED: readonly ScreenBox[] = [];

/**
 * One attempt at showing the map in a container, from creating the scene to disposing of it. A scene
 * that arrives after dispose() is destroyed at once, so a quick switch back to the 3D stage, a
 * navigation or a Strict Mode remount never leaves a second renderer behind. A failed scene is
 * destroyed too, releasing its WebGL context; trying again takes a new session.
 *
 * It owns the measurement being made on the map and the location being inspected, so both end with
 * the map: they are dropped when the summit changes to another place, and a retry starts with
 * none. The terrain height of the inspected place is looked up beside the inspection, never in it,
 * and ends with it: the lookup is abandoned whenever the place is dropped or replaced. The two
 * tools are never on together: starting either one stops the other, whoever starts it, and a pick
 * reaches only the tool that is on.
 *
 * The context menu is the reader's way to either tool, or to a place's coordinates, without turning
 * one on: opening it touches neither tool, Point info here starts the inspection like its button and
 * takes the place, and the menu closes with any change of the view, the summit or the map.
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
	private locale: Locale;
	private status: TopoMapStatus = 'loading';
	readonly measurement = new TopoMeasurement();
	readonly inspection = new PlaceInspection();
	readonly contextMenu = new PlaceContextMenu();
	readonly elevation: InspectionElevation;

	constructor({
		container,
		summit,
		unitSystem,
		locale,
		createScene,
		elevationSource,
		onStatus
	}: TopoMapSessionOptions) {
		this.elevation = new InspectionElevation(elevationSource);
		this.summit = summit;
		this.unitSystem = unitSystem;
		this.locale = locale;
		this.onStatus = onStatus;
		this.measurement.subscribe(() => this.measurementChanged());
		this.inspection.subscribe(() => this.inspectionChanged());
		void this.start(container, createScene);
	}

	setSummit(summit: TopoSummit): void {
		if (sameTopoSummit(this.summit, summit)) {
			return;
		}
		const moved = !sameTopoPlace(this.summit, summit);
		this.summit = summit;
		if (moved) {
			this.measurement.stop();
			this.inspection.stop();
			this.contextMenu.close();
			// Back to loading until the scene has drawn the new place; a failed map stays failed.
			this.report('loading');
		}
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

	setLocale(locale: Locale): void {
		if (this.locale === locale) {
			return;
		}
		this.locale = locale;
		this.scene?.setLocale(locale);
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

	/** Takes the middle of the map as the next place of the tool that is on; no map, no place. */
	pickMapCenter(): void {
		const center = this.scene?.center();
		if (center) {
			this.pick(center);
		}
	}

	/**
	 * Takes the place of the open context menu for the inspection, starting it where it is not on, which
	 * stops a measurement as the Point info button does. Nothing happens once the menu is closed.
	 */
	inspectHere(): void {
		const menu = this.contextMenu.snapshot();
		if (!menu) {
			return;
		}
		this.contextMenu.close();
		this.inspection.start();
		this.inspection.select(menu.place);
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

	/**
	 * Tells the marks laid over the map to place themselves again, for a surface drawn over it that
	 * has appeared, gone or changed size: they keep clear of such surfaces as they were when last placed.
	 */
	overlayChanged(): void {
		this.viewChanged();
	}

	subscribeView(listener: () => void): () => void {
		this.viewListeners.add(listener);

		return () => this.viewListeners.delete(listener);
	}

	dispose(): void {
		this.abort.abort();
		this.viewListeners.clear();
		this.measurement.dispose();
		this.inspection.dispose();
		this.contextMenu.dispose();
		this.elevation.dispose();
		this.releaseScene();
	}

	private async start(container: HTMLElement, createScene: CreateTopoMapScene): Promise<void> {
		const requested = this.summit;
		const requestedUnits = this.unitSystem;
		const requestedLocale = this.locale;
		let scene: TopoMapScene;
		try {
			scene = await createScene({
				container,
				summit: requested,
				unitSystem: requestedUnits,
				locale: requestedLocale,
				signal: this.abort.signal,
				events: {
					onReady: () => this.report('ready'),
					onFailure: (error) => this.fail(error),
					onViewChange: () => {
						this.contextMenu.close();
						this.viewChanged();
					},
					onPick: (place) => this.pick(place),
					onContextMenu: (place, at) => this.openContextMenu(place, at)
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
		if (requestedLocale !== this.locale) {
			scene.setLocale(this.locale);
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
		if (this.measurement.snapshot().phase !== 'inactive') {
			this.drawMeasurement();
		}
		if (this.inspection.snapshot().phase !== 'inactive') {
			this.drawInspection();
		}
		this.viewChanged();
	}

	private openContextMenu(rawPlace: Coordinates, at: MapPoint): void {
		const place = normalizeCoordinates(rawPlace);
		if (place) {
			this.contextMenu.open({ place, at });
		}
	}

	private pick(place: Coordinates): void {
		if (this.inspection.snapshot().phase !== 'inactive') {
			this.inspection.select(place);
		} else {
			this.measurement.place(place);
		}
	}

	// Each tool, once on, stops the other before it draws, so the map never holds both overlays.
	private measurementChanged(): void {
		if (this.measurement.snapshot().phase !== 'inactive') {
			this.inspection.stop();
		}
		this.drawMeasurement();
	}

	private inspectionChanged(): void {
		if (this.inspection.snapshot().phase !== 'inactive') {
			this.measurement.stop();
		}
		this.drawInspection();
		this.elevation.follow(selectedPlace(this.inspection.snapshot()));
	}

	private drawMeasurement(): void {
		this.scene?.showMeasurement(drawingOf(this.measurement.snapshot()));
		this.syncPicking();
	}

	private drawInspection(): void {
		this.scene?.showInspection(markerOf(this.inspection.snapshot()));
		this.syncPicking();
	}

	// The map takes a place while either tool is waiting for one; an inspection always is.
	private syncPicking(): void {
		this.scene?.setPicking(
			isPicking(this.measurement.snapshot()) || this.inspection.snapshot().phase !== 'inactive'
		);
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
