import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const publicFile = (name: string) => readFileSync(resolve(__dirname, '../../public', name));
function pngHeader(png: Buffer) {
	expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');

	return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), colorType: png[25] };
}

describe('pass-favicon.svg', () => {
	const svg = publicFile('brand/pass-favicon.svg').toString('utf8');

	it('stands on its own basalt tile, so it reads on a light or a dark tab bar', () => {
		expect(svg).toMatch(/<rect width="64" height="64" rx="\d+" fill="#18171b"\/>/);
		expect(svg.match(/fill="#f1e9e2"/g)).toHaveLength(1);
		expect(svg.match(/fill="#e08e47"/g)).toHaveLength(1);
	});

	it('is self-contained and flat', () => {
		expect(svg).not.toMatch(/<image|href=|url\(|filter|@import|<script|Gradient/i);
	});
});

describe('favicon.ico', () => {
	const ico = publicFile('favicon.ico');
	const count = ico.readUInt16LE(4);

	it('is the static fallback with 16, 32 and 48 px frames', () => {
		const sizes = Array.from({ length: count }, (_, i) => ico[6 + 16 * i]);

		expect(ico.readUInt16LE(0)).toBe(0);
		expect(ico.readUInt16LE(2)).toBe(1);
		expect(sizes).toEqual([16, 32, 48]);
	});

	// Browsers ask for /favicon.ico on their own; pages point at the new name, which no cache holds.
	it('is the same file at the address browsers guess and at the one pages declare', () => {
		expect(ico.equals(publicFile('brand/pass-favicon.ico'))).toBe(true);
	});

	// RGBA frames, because some ICO decoders reject any other PNG color type.
	it('holds RGBA PNG frames', () => {
		for (let i = 0; i < count; i++) {
			const offset = ico.readUInt32LE(6 + 16 * i + 12);
			expect(pngHeader(ico.subarray(offset)).colorType).toBe(6);
		}
	});
});

describe('pass-app-icon-180.png', () => {
	it('is an opaque 180 px square', () => {
		const png = publicFile('brand/pass-app-icon-180.png');

		expect(pngHeader(png)).toEqual({ width: 180, height: 180, colorType: 2 });
		expect(png.includes('tRNS')).toBe(false);
	});
});

describe('brand/serendipeak-mark-v3.png', () => {
	const png = publicFile('brand/serendipeak-mark-v3.png');

	it('is an opaque square of the size the metadata declares', () => {
		expect(pngHeader(png)).toMatchObject({ width: 1200, height: 1200 });
		expect(png.includes('tRNS')).toBe(false);
	});

	// The deployment health check and older links ask for the unversioned address.
	it('is the same file at the unversioned address', () => {
		expect(png.equals(publicFile('brand/serendipeak-mark.png'))).toBe(true);
	});
});
