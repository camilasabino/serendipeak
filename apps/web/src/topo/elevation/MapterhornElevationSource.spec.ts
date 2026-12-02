import { describe, expect, it } from 'vitest';
import { tileOf } from '../test-support/terrariumPixels';
import { MapterhornElevationSource } from './MapterhornElevationSource';
import type { TileLoader } from './mapterhornTileLoader';
import { tileKey, type TileAddress, type TilePixels } from './terrariumTile';

const MATTERHORN = { latitude: 45.97639, longitude: 7.65861 };
// Same zoom-12 tile as the Matterhorn, and three others each a tile away.
const NEARBY = { latitude: 45.99, longitude: 7.66 };
const EAST = { latitude: 45.97639, longitude: 7.8 };
const SOUTH = { latitude: 45.85, longitude: 7.65861 };
const WEST = { latitude: 45.97639, longitude: 7.5 };

/** A loader that answers each address when the test says so, and records what it was asked. */
class FakeTiles {
	readonly requested: { address: TileAddress; signal: AbortSignal }[] = [];
	private readonly pending = new Map<
		string,
		{ resolve: (pixels: TilePixels | undefined) => void; reject: (error: unknown) => void }
	>();

	readonly load: TileLoader = (address, signal) => {
		this.requested.push({ address, signal });

		return new Promise((resolve, reject) => {
			this.pending.set(tileKey(address), { resolve, reject });
			signal.addEventListener('abort', () => reject(signal.reason), { once: true });
		});
	};

	keys(): string[] {
		return this.requested.map(({ address }) => tileKey(address));
	}

	answer(key: string, pixels: TilePixels | undefined): void {
		this.pending.get(key)!.resolve(pixels);
	}

	fail(key: string, error: unknown): void {
		this.pending.get(key)!.reject(error);
	}
}

const live = () => new AbortController().signal;
const FLAT_1000 = tileOf(() => 1000);

describe('MapterhornElevationSource', () => {
	it('asks for the zoom-12 tile that holds the place and reads the height from it', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);

		const pending = source.elevationAt(MATTERHORN, live());
		tiles.answer('12/2135/1457', FLAT_1000);

		expect(await pending).toBeCloseTo(1000, 6);
		expect(tiles.keys()).toEqual(['12/2135/1457']);
	});

	it('reads the place from the tile in the pixel it falls in', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const pending = source.elevationAt({ latitude: 0.0005, longitude: 0.0005 }, live());
		// The origin of tile 2048/2048 is its top left; the place is a few pixels in and a few up, so
		// it falls in the bottom rows of the tile north of it.
		tiles.answer(
			'12/2048/2047',
			tileOf((x, y) => (x < 6 && y > 505 ? 2500 : 100))
		);

		expect(await pending).toBeCloseTo(2500, 6);
	});

	it('shares one download between lookups that need the same tile', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);

		const first = source.elevationAt(MATTERHORN, live());
		const second = source.elevationAt(NEARBY, live());
		tiles.answer('12/2135/1457', FLAT_1000);

		expect(await Promise.all([first, second])).toEqual([
			expect.closeTo(1000, 6),
			expect.closeTo(1000, 6)
		]);
		expect(tiles.requested).toHaveLength(1);
	});

	it('does not download a tile again while it is held', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const first = source.elevationAt(MATTERHORN, live());
		tiles.answer('12/2135/1457', FLAT_1000);
		await first;

		await expect(source.elevationAt(NEARBY, live())).resolves.toBeCloseTo(1000, 6);
		expect(tiles.requested).toHaveLength(1);
	});

	it('holds a bounded number of tiles, dropping the one used longest ago', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load, 2);
		const read = async (place: typeof MATTERHORN) => {
			const pending = source.elevationAt(place, live());
			const key = tiles.keys().at(-1)!;
			tiles.answer(key, FLAT_1000);
			await pending;
		};

		await read(MATTERHORN);
		await read(EAST);
		// Using the first again makes the second the oldest.
		await source.elevationAt(MATTERHORN, live());
		await read(SOUTH);
		expect(tiles.requested).toHaveLength(3);

		await source.elevationAt(MATTERHORN, live());
		expect(tiles.requested).toHaveLength(3);

		await read(EAST);
		expect(tiles.requested).toHaveLength(4);
		expect(tiles.keys().at(-1)).toBe(tiles.keys()[1]);
	});

	it('says there is no height where the provider has no tile, and remembers that', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const open = { latitude: 0, longitude: -140 };
		const first = source.elevationAt(open, live());
		tiles.answer(tiles.keys()[0]!, undefined);

		expect(await first).toBeUndefined();
		expect(await source.elevationAt(open, live())).toBeUndefined();
		expect(tiles.requested).toHaveLength(1);
	});

	it('says there is no height where a cell of the tile is missing, and never zero', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const gap = tileOf(() => 1000);
		gap.data.fill(0);
		const pending = source.elevationAt(MATTERHORN, live());
		tiles.answer('12/2135/1457', gap);

		expect(await pending).toBeUndefined();
	});

	it('holds no place past Mercator or outside the numbers, and asks for nothing', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);

		expect(await source.elevationAt({ latitude: 88, longitude: 0 }, live())).toBeUndefined();
		expect(
			await source.elevationAt({ latitude: Number.NaN, longitude: 0 }, live())
		).toBeUndefined();
		expect(tiles.requested).toEqual([]);
	});

	it('rejects a failed download, and forgets it so the next lookup tries again', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const failing = source.elevationAt(MATTERHORN, live());
		tiles.fail('12/2135/1457', new Error('offline'));
		await expect(failing).rejects.toThrow('offline');

		const retry = source.elevationAt(MATTERHORN, live());
		tiles.answer('12/2135/1457', FLAT_1000);

		await expect(retry).resolves.toBeCloseTo(1000, 6);
		expect(tiles.requested).toHaveLength(2);
	});

	it('lets every lookup on a failed download hear of it', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const first = source.elevationAt(MATTERHORN, live());
		const second = source.elevationAt(NEARBY, live());
		tiles.fail('12/2135/1457', new Error('offline'));

		await expect(first).rejects.toThrow('offline');
		await expect(second).rejects.toThrow('offline');
	});

	it('rejects at once, and asks for nothing, for a lookup already abandoned', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const abandoned = new AbortController();
		abandoned.abort(new Error('gone'));

		await expect(source.elevationAt(MATTERHORN, abandoned.signal)).rejects.toThrow('gone');
		expect(tiles.requested).toEqual([]);
	});

	it('aborts a download once the only lookup waiting for it is abandoned', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const lookup = new AbortController();
		const pending = source.elevationAt(MATTERHORN, lookup.signal);
		const rejected = expect(pending).rejects.toThrow('gone');

		lookup.abort(new Error('gone'));
		await rejected;

		expect(tiles.requested[0]!.signal.aborted).toBe(true);
	});

	it('keeps a download that another lookup still waits for', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const leaving = new AbortController();
		const staying = new AbortController();
		const left = source.elevationAt(MATTERHORN, leaving.signal);
		const stayed = source.elevationAt(NEARBY, staying.signal);
		const leftRejected = expect(left).rejects.toThrow('gone');

		leaving.abort(new Error('gone'));
		await leftRejected;
		expect(tiles.requested[0]!.signal.aborted).toBe(false);

		tiles.answer('12/2135/1457', FLAT_1000);
		await expect(stayed).resolves.toBeCloseTo(1000, 6);
	});

	it('downloads again after an abandoned download, not reusing it', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const lookup = new AbortController();
		const abandoned = source.elevationAt(MATTERHORN, lookup.signal);
		const rejected = expect(abandoned).rejects.toThrow('gone');
		lookup.abort(new Error('gone'));
		await rejected;

		const again = source.elevationAt(MATTERHORN, live());
		tiles.answer('12/2135/1457', FLAT_1000);

		await expect(again).resolves.toBeCloseTo(1000, 6);
		expect(tiles.requested).toHaveLength(2);
	});

	it('does not abort a download that already finished when a lookup leaves late', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const lookup = new AbortController();
		const pending = source.elevationAt(MATTERHORN, lookup.signal);
		tiles.answer('12/2135/1457', FLAT_1000);
		await pending;
		lookup.abort();

		expect(tiles.requested[0]!.signal.aborted).toBe(false);
		await expect(source.elevationAt(NEARBY, live())).resolves.toBeCloseTo(1000, 6);
		expect(tiles.requested).toHaveLength(1);
	});

	it('serves tiles to places a tile apart without mixing them up', async () => {
		const tiles = new FakeTiles();
		const source = new MapterhornElevationSource(tiles.load);
		const west = source.elevationAt(WEST, live());
		const east = source.elevationAt(EAST, live());
		tiles.answer(
			tiles.keys()[0]!,
			tileOf(() => 111)
		);
		tiles.answer(
			tiles.keys()[1]!,
			tileOf(() => 222)
		);

		expect(await west).toBeCloseTo(111, 6);
		expect(await east).toBeCloseTo(222, 6);
	});
});
