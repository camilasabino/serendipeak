const VARINT = 0;
const BYTES = 2;

function varint(value: number): number[] {
	const bytes: number[] = [];
	for (let rest = value; ; rest >>>= 7) {
		if (rest < 128) return [...bytes, rest];
		bytes.push((rest & 127) | 128);
	}
}

const number = (field: number, value: number) => [
	...varint((field << 3) | VARINT),
	...varint(value)
];
const bytes = (field: number, content: number[]) => [
	...varint((field << 3) | BYTES),
	...varint(content.length),
	...content
];

/** A Mapbox Vector Tile whose one polygon, in the named layer, covers the whole tile. */
export function filledVectorTile(layer: string): Buffer {
	const extent = 4096;
	// MoveTo the origin, three LineTos round the square, ClosePath; offsets are zigzag encoded.
	const ring = [9, 0, 0, 26, 8192, 0, 0, 8192, 8191, 0, 15];
	const polygon = [...number(3, 3), ...bytes(4, ring.flatMap(varint))];

	return Buffer.from(
		bytes(3, [
			...number(15, 2),
			...bytes(1, [...Buffer.from(layer)]),
			...bytes(2, polygon),
			...number(5, extent)
		])
	);
}
