import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { brotliDecompressSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const publicRoot = path.resolve(__dirname, '../../public');
const contracts = path.resolve(__dirname, '../../../../contracts/v1');
const read = (name: string) => readFileSync(path.join(__dirname, name), 'utf8');

const WOFF2_HEADER_BYTES = 48;
const GLYF = 10;
const LOCA = 11;
const CUSTOM_TAG = 63;

/** The characters a WOFF2 file draws, read from its cmap: format 4 and 12 subtables. */
function charactersOf(file: Buffer): Set<number> {
	expect(file.toString('latin1', 0, 4)).toBe('wOF2');
	const tableCount = file.readUInt16BE(12);
	const compressedLength = file.readUInt32BE(20);
	let at = WOFF2_HEADER_BYTES;
	const base128 = () => {
		let value = 0;
		for (;;) {
			const byte = file[at++]!;
			value = value * 128 + (byte & 127);
			if (byte < 128) return value;
		}
	};
	let offset = 0;
	let cmapAt = -1;
	for (let index = 0; index < tableCount; index += 1) {
		const flags = file[at++]!;
		const known = flags & 63;
		let tag = known === 0 ? 'cmap' : '';
		if (known === CUSTOM_TAG) {
			tag = file.toString('latin1', at, at + 4);
			at += 4;
		}
		const version = flags >> 6;
		const length = base128();
		const outlines = known === GLYF || known === LOCA;
		const transformed = outlines ? version !== 3 : version !== 0;
		const stored = transformed ? base128() : length;
		if (tag === 'cmap') cmapAt = offset;
		offset += stored;
	}
	const tables = brotliDecompressSync(file.subarray(at, at + compressedLength));
	const cmap = tables.subarray(cmapAt);
	const found = new Set<number>();
	for (let index = 0; index < cmap.readUInt16BE(2); index += 1) {
		const table = cmap.subarray(cmap.readUInt32BE(4 + 8 * index + 4));
		const format = table.readUInt16BE(0);
		if (format === 4) {
			const segments = table.readUInt16BE(6) / 2;
			for (let segment = 0; segment < segments; segment += 1) {
				const end = table.readUInt16BE(14 + 2 * segment);
				const start = table.readUInt16BE(16 + 2 * (segments + segment));
				const delta = table.readUInt16BE(16 + 2 * (2 * segments + segment));
				const rangeAt = 16 + 2 * (3 * segments + segment);
				const range = table.readUInt16BE(rangeAt);
				for (let code = start; code <= end && code < 0xffff; code += 1) {
					const glyph =
						range === 0 ? code + delta : table.readUInt16BE(rangeAt + range + 2 * (code - start));
					if ((glyph & 0xffff) !== 0) found.add(code);
				}
			}
		} else if (format === 12) {
			for (let group = 0; group < table.readUInt32BE(12); group += 1) {
				const start = table.readUInt32BE(16 + 12 * group);
				for (let code = start; code <= table.readUInt32BE(20 + 12 * group); code += 1) {
					found.add(code);
				}
			}
		}
	}
	return found;
}

const faces = [...read('fonts.css').matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
	const value = (name: string) =>
		new RegExp(`${name}:\\s*([^;]+);`).exec(body as string)?.[1]?.trim() ?? '';
	const url = /url\('([^']+)'\)/.exec(value('src'))?.[1] ?? '';

	return {
		family: value('font-family').replace(/'/g, ''),
		display: value('font-display'),
		url,
		ranges: value('unicode-range')
			.split(',')
			.map((range) => {
				const [from, to] = range.trim().slice(2).split('-');
				return [Number.parseInt(from!, 16), Number.parseInt(to ?? from!, 16)] as const;
			}),
		characters: charactersOf(readFileSync(path.join(publicRoot, url)))
	};
});

/** Whether the file the browser is sent to for a character is one that draws it. */
function draws(family: string, character: string): boolean {
	const code = character.codePointAt(0)!;

	return faces
		.filter((face) => face.family === family)
		.filter(({ ranges }) => ranges.some(([from, to]) => code >= from && code <= to))
		.some(({ characters }) => characters.has(code));
}

/** Every text a mountain's document can show, as the contract's fixtures carry it. */
function* textsOf(value: unknown): Generator<string> {
	if (typeof value === 'string') yield value;
	else if (value && typeof value === 'object') {
		for (const inner of Object.values(value)) yield* textsOf(inner);
	}
}

function* fixtures(directory: string): Generator<string> {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const file = path.join(directory, entry.name);
		if (entry.isDirectory()) yield* fixtures(file);
		else if (entry.name.endsWith('.json')) yield file;
	}
}

// Drawn by the reader's own system face: an ideographic name in a photo credit, and arrows.
const SYSTEM_DRAWN = /[\p{Script=Han}\u2190\u2192]/u;

describe('web fonts', () => {
	it('are self-hosted with their licences, swap in, and are loaded with the app', () => {
		expect(faces.map(({ family }) => family)).toEqual([
			'Archivo SP',
			'Archivo SP',
			'SP Serif',
			'SP Serif'
		]);
		for (const { url, display } of faces) {
			expect(url).toMatch(/^\/fonts\/v\d+\/[a-z-]+\.woff2$/);
			expect(display).toBe('swap');
		}
		for (const licence of ['archivo-OFL.txt', 'sp-serif-OFL.txt']) {
			expect(readFileSync(path.join(publicRoot, 'fonts/v1', licence), 'utf8')).toContain(
				'SIL Open Font License'
			);
		}
		expect(read('../pages/_app.tsx')).toContain('../shell/fonts.css');
	});

	it.each(['Archivo SP', 'SP Serif'])(
		'%s draws the letters mountain names are written with, the okina included',
		(family) => {
			for (const name of [
				'Hawai\u02bbi',
				'Galdh\u00f8piggen',
				'Kl\u00ednovec',
				'\u00d6r\u00e6faj\u00f6kull',
				'A\u011fr\u0131 Da\u011f\u0131',
				'\u0141omnica',
				'Ngga Pulu',
				'\u00d1u\u00f1oa \u00bfqu\u00e9? \u00a1s\u00ed!',
				'Pok\u0101kohe'
			]) {
				const missing = [...name].filter((character) => !draws(family, character));
				expect(missing, name).toEqual([]);
			}
		}
	);

	it.each(['Archivo SP', 'SP Serif'])('%s draws every text of the contract fixtures', (family) => {
		const missing = new Set<string>();
		for (const file of fixtures(contracts)) {
			for (const text of textsOf(JSON.parse(readFileSync(file, 'utf8')))) {
				for (const character of text) {
					if (character < ' ' || SYSTEM_DRAWN.test(character)) continue;
					if (!draws(family, character)) missing.add(character);
				}
			}
		}
		expect([...missing]).toEqual([]);
	});

	it('leaves no width or weight in a stylesheet outside the cut axes', () => {
		expect(read('tokens.css')).toMatch(/body \{[^}]*font-synthesis: none;/);
		expect(read('tokens.css')).toContain('--sp-stretch-display: 112.5%');
		for (const [, weight] of read('tokens.css').matchAll(/--sp-weight-[a-z]+: (\d+)/g)) {
			expect(Number(weight)).toBeGreaterThanOrEqual(400);
			expect(Number(weight)).toBeLessThanOrEqual(650);
		}
	});
});
