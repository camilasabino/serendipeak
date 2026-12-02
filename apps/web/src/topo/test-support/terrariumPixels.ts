import { TILE_SIZE, type TilePixels } from '../elevation/terrariumTile';

/** The Terrarium bytes for a height: the inverse of `decodeTerrarium`, to its 1/256 m. */
export function terrariumBytes(meters: number): [number, number, number] {
	const shifted = Math.round((meters + 32768) * 256);

	return [Math.floor(shifted / 65536), Math.floor(shifted / 256) % 256, shifted % 256];
}

/** An opaque tile whose cell at (x, y) holds `heightAt(x, y)` meters. */
export function tileOf(heightAt: (x: number, y: number) => number): TilePixels {
	const data = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);
	for (let y = 0; y < TILE_SIZE; y += 1) {
		for (let x = 0; x < TILE_SIZE; x += 1) {
			setCell({ data }, x, y, heightAt(x, y));
		}
	}

	return { data };
}

export function setCell(pixels: TilePixels, x: number, y: number, meters: number): void {
	const index = (y * TILE_SIZE + x) * 4;
	const [red, green, blue] = terrariumBytes(meters);
	pixels.data.set([red, green, blue, 255], index);
}
