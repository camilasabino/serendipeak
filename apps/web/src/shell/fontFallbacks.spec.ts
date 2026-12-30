import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (name: string) => readFileSync(path.join(__dirname, name), 'utf8');
const stylesheet = read('fontFallbacks.css').replace(/\/\*[\s\S]*?\*\//g, '');
const tokens = read('tokens.css');

const faces = [...stylesheet.matchAll(/@font-face\s*\{([^}]*)\}/g)].map(([, body]) => {
	const value = (name: string) =>
		new RegExp(`(?:^|;)\\s*${name}:\\s*([^;]+);`).exec(body as string)?.[1]?.trim() ?? '';

	return {
		family: value('font-family').replace(/'/g, ''),
		source: value('src'),
		sizeAdjust: Number.parseFloat(value('size-adjust')),
		ascent: Number.parseFloat(value('ascent-override')),
		descent: Number.parseFloat(value('descent-override')),
		lineGap: value('line-gap-override')
	};
});

const stack = (token: string) =>
	(new RegExp(`${token}:\\s*([^;]+);`).exec(tokens)?.[1] ?? '')
		.split(',')
		.map((family) => family.trim().replace(/'/g, ''));

// The web fonts' own metrics, as percentages of the em.
const WEB_METRICS = {
	Archivo: { ascent: 87.8, descent: 21 },
	Serif: { ascent: 103.6, descent: 33.5 }
};

describe('font fallbacks', () => {
	it('are loaded with the app', () => {
		expect(read('../pages/_app.tsx')).toContain('../shell/fontFallbacks.css');
	});

	it('stand right after the web font in each stack, ahead of the unadjusted families', () => {
		const declared = [...new Set(faces.map((face) => face.family))];

		for (const [token, web, families] of [
			['--sp-face-ui', 'Archivo SP', ['Archivo Fallback']],
			['--sp-face-display', 'Archivo SP', ['Archivo Wide Fallback']],
			['--sp-face-read', 'SP Serif', ['Serif Fallback Georgia', 'Serif Fallback Noto']]
		] as const) {
			expect(declared).toEqual(expect.arrayContaining([...families]));
			expect(stack(token).slice(0, families.length + 1)).toEqual([web, ...families]);
		}
	});

	it('keep the web font line box whatever the width scaling', () => {
		for (const face of faces) {
			const web = WEB_METRICS[face.family.startsWith('Serif') ? 'Serif' : 'Archivo'];

			expect(face.source).toMatch(/^local\(/);
			expect((face.ascent * face.sizeAdjust) / 100).toBeCloseTo(web.ascent, 1);
			expect((face.descent * face.sizeAdjust) / 100).toBeCloseTo(web.descent, 1);
			expect(face.lineGap).toBe('0%');
		}
	});
});
