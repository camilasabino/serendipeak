import type { Coordinates } from '../../api/contract';
import type { TerrainElevationSource } from './TerrainElevationSource';
import {
	TERRAIN_ELEVATION_IDLE,
	sameCoordinates,
	type TerrainElevationState
} from './terrainElevation';

/** A lookup that has not answered by now never will usefully; the card stops saying it is loading. */
const LOOKUP_TIMEOUT_MS = 10_000;

/**
 * The terrain height of the place being inspected. It follows the place it is given, one lookup
 * for the latest, and tells whoever draws it when that changes. Picking another place abandons
 * the lookup of the last, so an answer that arrives late is never applied to the wrong place; a
 * failed or empty lookup becomes `unavailable` and never reaches the inspection or the map.
 */
export class InspectionElevation {
	private readonly listeners = new Set<() => void>();
	private state: TerrainElevationState = TERRAIN_ELEVATION_IDLE;
	private lookup: AbortController | undefined;

	constructor(
		private readonly source: TerrainElevationSource,
		private readonly timeoutMs: number = LOOKUP_TIMEOUT_MS
	) {}

	snapshot(): TerrainElevationState {
		return this.state;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	}

	/**
	 * Looks up the height of a place, or lets go of the last one for undefined. The place already
	 * loading or answered is left alone, so picking it again costs nothing; one that came back
	 * unavailable is looked up again, which is how a reader retries after a failure.
	 */
	follow(place: Coordinates | undefined): void {
		if (place === undefined) {
			this.abandon();
			this.move(TERRAIN_ELEVATION_IDLE);
			return;
		}
		const { state } = this;
		if (
			state.phase !== 'idle' &&
			state.phase !== 'unavailable' &&
			sameCoordinates(state.place, place)
		) {
			return;
		}
		this.abandon();
		const lookup = new AbortController();
		this.lookup = lookup;
		this.move({ phase: 'loading', place });
		void this.run(place, lookup);
	}

	/** Abandons any lookup and drops every listener; the state is left as it is, for nobody to read. */
	dispose(): void {
		this.abandon();
		this.listeners.clear();
	}

	private async run(place: Coordinates, lookup: AbortController): Promise<void> {
		let outcome: TerrainElevationState;
		try {
			const signal = AbortSignal.any([lookup.signal, AbortSignal.timeout(this.timeoutMs)]);
			const meters = await this.source.elevationAt(place, signal);
			outcome =
				meters !== undefined && Number.isFinite(meters)
					? { phase: 'available', place, meters }
					: { phase: 'unavailable', place };
		} catch (error) {
			if (lookup.signal.aborted) {
				return;
			}
			console.warn('The terrain elevation could not be looked up', error);
			outcome = { phase: 'unavailable', place };
		}
		if (lookup.signal.aborted) {
			return;
		}
		this.lookup = undefined;
		this.move(outcome);
	}

	private abandon(): void {
		this.lookup?.abort();
		this.lookup = undefined;
	}

	private move(next: TerrainElevationState): void {
		if (next === this.state) {
			return;
		}
		this.state = next;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}
