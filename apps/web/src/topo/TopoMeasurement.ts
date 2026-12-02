import type { Coordinates } from '../api/contract';
import {
	clearMeasurement,
	finishMeasurement,
	INACTIVE,
	placePoint,
	startMeasurement,
	undoPoint,
	type MeasurementState
} from './measurement';

/**
 * The measurement the reader is making on one map, a path of places added one by one. It holds the state the pure transitions in
 * `measurement.ts` produce and tells whoever draws or words it when that changes, so neither the map's
 * renderer nor the page keeps a copy. A transition that changes nothing is never announced, and the
 * snapshot is the same object until it does.
 */
export class TopoMeasurement {
	private readonly listeners = new Set<() => void>();
	private state: MeasurementState = INACTIVE;

	snapshot(): MeasurementState {
		return this.state;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	}

	start(): void {
		this.move(startMeasurement(this.state));
	}

	place(place: Coordinates): void {
		this.move(placePoint(this.state, place));
	}

	undo(): void {
		this.move(undoPoint(this.state));
	}

	finish(): void {
		this.move(finishMeasurement(this.state));
	}

	/** Forgets the places and keeps measuring: Clear while extending, New measurement once finished. */
	clear(): void {
		this.move(clearMeasurement(this.state));
	}

	/** Leaves the mode, dropping the places and the result. */
	stop(): void {
		this.move(INACTIVE);
	}

	/** Drops every listener; the state is left as it is, for nobody to read. */
	dispose(): void {
		this.listeners.clear();
	}

	private move(next: MeasurementState): void {
		if (next === this.state) {
			return;
		}
		this.state = next;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}
