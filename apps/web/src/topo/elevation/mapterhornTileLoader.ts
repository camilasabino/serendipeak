import { TILE_SIZE, tileKey, type TileAddress, type TilePixels } from './terrariumTile';

export type TileLoader = (
	address: TileAddress,
	signal: AbortSignal
) => Promise<TilePixels | undefined>;

const TILE_ORIGIN = 'https://tiles.mapterhorn.com';

// A colour no rounding or colour management leaves untouched is a colour a canvas that is altering
// what it reads back (a browser's fingerprinting protection) would not return exactly.
const CANARY = [131, 77, 201, 255];

/**
 * Fetches one Mapterhorn tile, a lossless WebP of Terrarium-encoded heights, and reads its pixels
 * through a canvas. Undefined where the provider has no tile (404: open sea, beyond its coverage);
 * rejects for any other failure, so a missing tile is never mistaken for an outage or the reverse.
 * The endpoint answers cross-origin requests, so the pixels are readable without a proxy.
 */
export async function loadMapterhornTile(
	address: TileAddress,
	signal: AbortSignal
): Promise<TilePixels | undefined> {
	const response = await fetch(`${TILE_ORIGIN}/${tileKey(address)}.webp`, { signal });
	if (response.status === 404) {
		return undefined;
	}
	if (!response.ok) {
		throw new Error(`Mapterhorn tile ${tileKey(address)} answered ${response.status}`);
	}
	const bitmap = await createImageBitmap(await response.blob());
	try {
		signal.throwIfAborted();
		if (bitmap.width !== TILE_SIZE || bitmap.height !== TILE_SIZE) {
			throw new Error(`Mapterhorn tile ${tileKey(address)} is ${bitmap.width}×${bitmap.height}`);
		}
		const context = canvasContext(TILE_SIZE);
		context.drawImage(bitmap, 0, 0);

		return { data: context.getImageData(0, 0, TILE_SIZE, TILE_SIZE).data };
	} finally {
		bitmap.close();
	}
}

function canvasContext(size: number): CanvasRenderingContext2D {
	const canvas = document.createElement('canvas');
	canvas.width = size;
	canvas.height = size;
	const context = canvas.getContext('2d', { willReadFrequently: true });
	if (context === null) {
		throw new Error('A 2D canvas is not available');
	}
	if (!readsBackExactly(context)) {
		throw new Error('The canvas does not return the pixels it was given');
	}

	return context;
}

function readsBackExactly(context: CanvasRenderingContext2D): boolean {
	context.fillStyle = `rgb(${CANARY[0]}, ${CANARY[1]}, ${CANARY[2]})`;
	context.fillRect(0, 0, 1, 1);
	const read = context.getImageData(0, 0, 1, 1).data;
	context.clearRect(0, 0, 1, 1);

	return CANARY.every((channel, index) => read[index] === channel);
}
