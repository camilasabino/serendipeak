import type { Coordinates } from '../api/contract';
import {
	INSPECTION_INACTIVE,
	selectPlace,
	startInspection,
	type InspectionState
} from './inspection';

/**
 * The location the reader is inspecting on one map or globe. It holds the state the pure transitions in
 * `inspection.ts` produce and tells whoever draws or words it when that changes. A transition that
 * changes nothing is never announced, and the snapshot is the same object until it does.
 */
export class PlaceInspection {
	private readonly listeners = new Set<() => void>();
	private state: InspectionState = INSPECTION_INACTIVE;

	snapshot(): InspectionState {
		return this.state;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	}

	start(): void {
		this.move(startInspection(this.state));
	}

	select(place: Coordinates): void {
		this.move(selectPlace(this.state, place));
	}

	/** Leaves the mode, dropping the place. */
	stop(): void {
		this.move(INSPECTION_INACTIVE);
	}

	/** Drops every listener; the state is left as it is, for nobody to read. */
	dispose(): void {
		this.listeners.clear();
	}

	private move(next: InspectionState): void {
		if (next === this.state) {
			return;
		}
		this.state = next;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}
