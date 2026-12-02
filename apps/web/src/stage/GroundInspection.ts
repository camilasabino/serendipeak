import type { InspectionElevation } from '../inspection/elevation/InspectionElevation';
import { selectedPlace } from '../inspection/inspection';
import { PlaceContextMenu } from '../inspection/PlaceContextMenu';
import { PlaceInspection } from '../inspection/PlaceInspection';
import type { Ground } from './globe/ground';

/**
 * Point info on the 3D stage: the location being inspected, its terrain height and the context menu,
 * kept in step with the globe they are drawn on. The state and the height lookup are the topographic
 * map's own; each view holds its own instance, so neither tool touches the other's.
 *
 * It is offered around one subject at a time, the mountain on stage. Changing it, to another
 * mountain or to none (the atlas, or the map laid over the globe), ends the tool and the menu; so
 * does losing the scene. Camera moves, resizes and fullscreen keep the selected place.
 */
export class GroundInspection {
	readonly inspection = new PlaceInspection();
	readonly contextMenu = new PlaceContextMenu();
	private ground: Ground | undefined;
	private subject: string | undefined;

	constructor(readonly elevation: InspectionElevation) {
		this.inspection.subscribe(() => this.inspectionChanged());
	}

	setSubject(subject: string | undefined): void {
		if (subject === this.subject) {
			return;
		}
		this.subject = subject;
		this.end();
	}

	/** Draws on this globe and listens to it until the returned release is called. */
	attach(ground: Ground): () => void {
		this.ground = ground;
		const release = ground.subscribeGround({
			pick: (place) => this.inspection.select(place),
			contextMenu: (place, at) => {
				if (this.subject !== undefined) {
					this.contextMenu.open({ place, at });
				}
			},
			viewChanged: () => this.contextMenu.close(),
			menuOpen: () => this.contextMenu.snapshot() !== undefined
		});
		this.draw();
		let released = false;

		return () => {
			if (released) {
				return;
			}
			released = true;
			this.end();
			release();
			if (this.ground === ground) {
				this.ground = undefined;
			}
		};
	}

	start(): void {
		if (this.subject !== undefined) {
			this.inspection.start();
		}
	}

	stop(): void {
		this.inspection.stop();
	}

	/** Takes the place at the middle of the view; false where there is no terrain there to take. */
	inspectCenter(): boolean {
		const place = this.ground?.groundAtViewCenter();
		if (!place) {
			return false;
		}
		this.inspection.select(place);

		return true;
	}

	/** Takes the place of the open context menu, starting the tool where it is not on. */
	inspectHere(): void {
		const menu = this.contextMenu.snapshot();
		if (!menu) {
			return;
		}
		this.contextMenu.close();
		this.start();
		this.inspection.select(menu.place);
	}

	private end(): void {
		this.contextMenu.close();
		this.inspection.stop();
	}

	private inspectionChanged(): void {
		this.draw();
		this.elevation.follow(selectedPlace(this.inspection.snapshot()));
	}

	private draw(): void {
		const state = this.inspection.snapshot();
		this.ground?.setGroundPicking(state.phase !== 'inactive');
		this.ground?.showGroundMark(selectedPlace(state));
	}
}

/** The part of the tool a scene session holds: where it is drawn. */
export interface GroundTool {
	attach(ground: Ground): () => void;
}
