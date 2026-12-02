import type { Coordinates } from '../../api/contract';
import { loadMapterhornTile, type TileLoader } from './mapterhornTileLoader';
import type { TerrainElevationSource } from './TerrainElevationSource';
import {
	locateOnTile,
	sampleElevation,
	tileKey,
	type TileAddress,
	type TilePixels
} from './terrariumTile';

/**
 * Four decoded tiles are about 4 MB. A reader inspecting an area stays within one zoom-12 tile
 * (some 20 km across) or crosses into a neighbour, so a handful covers the places they pick
 * without a second download; the browser's HTTP cache (the tiles are public for a week) covers the rest.
 */
const MAX_TILES = 4;

interface TileEntry {
	readonly result: Promise<TilePixels | undefined>;
	readonly download: AbortController;
	/** Lookups waiting on the download; it is abandoned only once the last one has left. */
	waiting: number;
	settled: boolean;
}

/**
 * Terrain heights from Mapterhorn's terrarium tiles, one tile per place: the zoom-12 tile that holds
 * it, fetched on first use. Heights are a digital elevation model's, of the terrain surface and not
 * of anything surveyed at the place; the vertical datum follows the source dataset behind each
 * tile (mostly an orthometric, sea-level based height).
 *
 * Lookups that need the same tile share one download, and a download nobody waits for any more is
 * aborted. A failed download is forgotten so that the next lookup tries again; a tile the provider
 * does not have is remembered, as it will not appear.
 */
export class MapterhornElevationSource implements TerrainElevationSource {
	private readonly tiles = new Map<string, TileEntry>();

	constructor(
		private readonly loadTile: TileLoader = loadMapterhornTile,
		private readonly capacity: number = MAX_TILES
	) {}

	async elevationAt(place: Coordinates, signal: AbortSignal): Promise<number | undefined> {
		signal.throwIfAborted();
		const location = locateOnTile(place);
		if (location === undefined) {
			return undefined;
		}
		const pixels = await this.tile(location, signal);

		return pixels && sampleElevation(pixels, location.column, location.row);
	}

	private tile(address: TileAddress, signal: AbortSignal): Promise<TilePixels | undefined> {
		const key = tileKey(address);
		const known = this.tiles.get(key);
		if (known) {
			// Most recently used last, so the oldest is the first to go.
			this.tiles.delete(key);
			this.tiles.set(key, known);

			return this.wait(key, known, signal);
		}
		const entry = this.start(key, address);
		this.tiles.set(key, entry);
		this.evict();

		return this.wait(key, entry, signal);
	}

	private start(key: string, address: TileAddress): TileEntry {
		const download = new AbortController();
		const entry: TileEntry = {
			download,
			waiting: 0,
			settled: false,
			result: this.loadTile(address, download.signal).then(
				(pixels) => {
					entry.settled = true;

					return pixels;
				},
				(error: unknown) => {
					entry.settled = true;
					this.forget(key, entry);
					throw error;
				}
			)
		};
		// Nobody may be waiting by the time it fails; the rejection is then expected, not unhandled.
		entry.result.catch(() => undefined);

		return entry;
	}

	private wait(
		key: string,
		entry: TileEntry,
		signal: AbortSignal
	): Promise<TilePixels | undefined> {
		entry.waiting += 1;

		return new Promise((resolve, reject) => {
			let waiting = true;
			const leave = (finish: () => void) => {
				if (!waiting) {
					return;
				}
				waiting = false;
				signal.removeEventListener('abort', onAbort);
				entry.waiting -= 1;
				finish();
			};
			const onAbort = () =>
				leave(() => {
					if (entry.waiting === 0 && !entry.settled) {
						entry.download.abort(signal.reason);
						this.forget(key, entry);
					}
					reject(signal.reason);
				});
			signal.addEventListener('abort', onAbort, { once: true });
			entry.result.then(
				(pixels) => leave(() => resolve(pixels)),
				(error: unknown) => leave(() => reject(error))
			);
		});
	}

	private forget(key: string, entry: TileEntry): void {
		if (this.tiles.get(key) === entry) {
			this.tiles.delete(key);
		}
	}

	private evict(): void {
		while (this.tiles.size > this.capacity) {
			const oldest = this.tiles.keys().next().value;
			if (oldest === undefined) {
				return;
			}
			this.tiles.delete(oldest);
		}
	}
}
