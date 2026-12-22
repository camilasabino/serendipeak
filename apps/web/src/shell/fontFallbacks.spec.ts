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
	Marcellus: { ascent: 97.41, descent: 27.98 },
	Archivo: { ascent: 87.8, descent: 21 }
};

describe('font fallbacks', () => {
	it('are loaded with the app', () => {
		expect(read('../pages/_app.tsx')).toContain('../shell/fontFallbacks.css');
	});

	it('stand right after the web font in each stack, ahead of the unadjusted families', () => {
		const declared = [...new Set(faces.map((face) => face.family))];

		for (const [token, web, prefix] of [
			['--sp-face-display', 'Marcellus', 'Marcellus Fallback'],
			['--sp-face-ui', 'Archivo Variable', 'Archivo Fallback']
		] as const) {
			const families = declared.filter((family) => family.startsWith(prefix));

			expect(families.length).toBeGreaterThan(0);
			expect(stack(token).slice(0, families.length + 1)).toEqual([web, ...families]);
		}
	});

	it('keep the web font line box whatever the width scaling', () => {
		for (const face of faces) {
			const web = WEB_METRICS[face.family.startsWith('Marcellus') ? 'Marcellus' : 'Archivo'];

			expect(face.source).toMatch(/^local\(/);
			expect((face.ascent * face.sizeAdjust) / 100).toBeCloseTo(web.ascent, 1);
			expect((face.descent * face.sizeAdjust) / 100).toBeCloseTo(web.descent, 1);
			expect(face.lineGap).toBe('0%');
		}
	});
});
