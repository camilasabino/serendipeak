import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const publicFile = (name: string) => readFileSync(resolve(__dirname, '../../public', name));
function pngHeader(png: Buffer) {
	expect(png.subarray(1, 4).toString('latin1')).toBe('PNG');

	return { width: png.readUInt32BE(16), height: png.readUInt32BE(20), colorType: png[25] };
}

const svg = publicFile('favicon.svg').toString('utf8');

describe('favicon.svg', () => {
	it('keeps the light contours as the default and fallback', () => {
		expect(svg).toMatch(/\.contours\s*\{\s*fill:\s*#EEE6DF;\s*\}/i);
		expect(svg).toMatch(/class="contours"[^>]*fill="#EEE6DF"/i);
	});

	it('switches the contours to basalt on a light colour scheme only', () => {
		const rules = [...svg.matchAll(/@media\s*\(([^)]+)\)\s*\{([^}]*\{[^}]*\})\s*\}/g)];

		expect(rules).toHaveLength(1);
		expect(rules[0]![1]).toBe('prefers-color-scheme: light');
		expect(rules[0]![2]).toMatch(/\.contours\s*\{\s*fill:\s*#211D19;\s*\}/i);
	});

	it('leaves the summit triangle copper in both schemes', () => {
		expect(svg).toMatch(/<path fill="#DA9766" d=/);
		expect(svg.match(/#DA9766/gi)).toHaveLength(1);
	});

	it('is self-contained, transparent and unfiltered', () => {
		expect(svg).toContain('viewBox="0 0 1254 1254"');
		expect(svg).not.toMatch(/<image|href=|url\(|filter|<rect|@import|<script/i);
	});
});

describe('favicon.ico', () => {
	it('is the static fallback with 16, 32 and 48 px frames', () => {
		const ico = publicFile('favicon.ico');
		const count = ico.readUInt16LE(4);
		const sizes = Array.from({ length: count }, (_, i) => ico[6 + 16 * i]);

		expect(ico.readUInt16LE(0)).toBe(0);
		expect(ico.readUInt16LE(2)).toBe(1);
		expect(sizes).toEqual([16, 32, 48]);
	});

	// Search results and light tab bars show the icon on white, where light contours need their
	// own dark ground. RGBA frames, because some ICO decoders reject any other PNG color type.
	it('holds RGBA PNG frames', () => {
		const ico = publicFile('favicon.ico');

		for (let i = 0; i < 3; i++) {
			const offset = ico.readUInt32LE(6 + 16 * i + 12);
			expect(pngHeader(ico.subarray(offset)).colorType).toBe(6);
		}
	});
});

describe.each([
	['brand/favicon-96x96.png', 96],
	['brand/apple-touch-icon.png', 180]
])('%s', (name, size) => {
	it(`is an opaque ${size} px square`, () => {
		const png = publicFile(name);

		expect(pngHeader(png)).toEqual({ width: size, height: size, colorType: 2 });
		expect(png.includes('tRNS')).toBe(false);
	});
});

describe('brand/serendipeak-mark-v2.png', () => {
	it('is the approved mark, unaltered, at a new address', () => {
		expect(
			publicFile('brand/serendipeak-mark-v2.png').equals(publicFile('brand/serendipeak-mark.png'))
		).toBe(true);
	});
});
