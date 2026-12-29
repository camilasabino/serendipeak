import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const sourceRoot = path.resolve(import.meta.dirname, '..');
const tokens = readFileSync(path.join(import.meta.dirname, 'tokens.css'), 'utf8');

const brand = {
	stage: '#0B1219',
	ink: '#14202A',
	glacier: '#2A78A8',
	glacierDark: '#1D5F8A',
	glacierLight: '#8CB8D2',
	paper: '#F1F3EF',
	paperBright: '#F7F8F5',
	mist: '#D7DEE1'
} as const;

const identity = {
	basalt: '#18171B',
	basalt1: '#232127',
	basalt2: '#322E34',
	basalt3: '#433D45',
	snow: '#F1E9E2',
	snowMuted: '#B8ACA6',
	ochre: '#E08E47',
	ochreLight: '#F0A266',
	ochreInk: '#1A0F06',
	ice: '#9CBBED',
	mapMark: '#FF7A3D'
} as const;

const white = '#FFFFFF';

function channel(hex: string, index: number): number {
	return Number.parseInt(hex.slice(index, index + 2), 16);
}

function linear(channelValue: number): number {
	const value = channelValue / 255;
	return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
	return (
		0.2126 * linear(channel(hex, 1)) +
		0.7152 * linear(channel(hex, 3)) +
		0.0722 * linear(channel(hex, 5))
	);
}

function contrast(foreground: string, background: string): number {
	const lighter = Math.max(luminance(foreground), luminance(background));
	const darker = Math.min(luminance(foreground), luminance(background));
	return (lighter + 0.05) / (darker + 0.05);
}

function hex(value: number): string {
	return Math.round(value).toString(16).padStart(2, '0');
}

// What a translucent fill looks like once composited over an opaque backdrop.
function over(foreground: string, alpha: number, background: string): string {
	const mix = (index: number) =>
		hex(alpha * channel(foreground, index) + (1 - alpha) * channel(background, index));
	return `#${mix(1)}${mix(3)}${mix(5)}`;
}

function* styleSheets(directory: string): Generator<string> {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const entryPath = path.join(directory, entry.name);
		if (entry.isDirectory()) {
			yield* styleSheets(entryPath);
		} else if (entry.name.endsWith('.css')) {
			yield entryPath;
		}
	}
}

describe('brand tokens', () => {
	it('keeps the approved palette as the only brand hex values', () => {
		for (const [token, value] of [
			['--sp-stage', brand.stage],
			['--sp-glacier', brand.glacier],
			['--sp-glacier-dark', brand.glacierDark],
			['--sp-glacier-light', brand.glacierLight],
			['--sp-paper', brand.paper],
			['--sp-paper-bright', brand.paperBright],
			['--sp-mist', brand.mist]
		] as const) {
			expect(tokens.toLowerCase()).toContain(`${token}: ${value.toLowerCase()}`);
		}
	});

	it('maps text, accent and focus roles onto that palette', () => {
		expect(tokens).toContain('--sp-accent: var(--sp-glacier)');
		expect(tokens).toContain('--sp-accent-hover: var(--sp-glacier-dark)');
		expect(tokens).toContain('--sp-link-on-stage: var(--sp-glacier-light)');
		expect(tokens).toContain('--sp-link-on-stage-hover: var(--sp-paper-bright)');
		expect(tokens).toContain('--sp-rule: color-mix(in srgb, var(--sp-mist) 22%, transparent)');
	});

	it('keeps the identity palette as brand hex values', () => {
		for (const [token, value] of [
			['--sp-basalt', identity.basalt],
			['--sp-basalt-1', identity.basalt1],
			['--sp-basalt-2', identity.basalt2],
			['--sp-basalt-3', identity.basalt3],
			['--sp-snow', identity.snow],
			['--sp-snow-muted', identity.snowMuted],
			['--sp-ochre', identity.ochre],
			['--sp-ochre-light', identity.ochreLight],
			['--sp-ochre-ink', identity.ochreInk],
			['--sp-ice', identity.ice],
			['--sp-map-mark', identity.mapMark]
		] as const) {
			expect(tokens.toLowerCase()).toContain(`${token}: ${value.toLowerCase()}`);
		}
	});

	it('allows no hex value in the tokens outside the two palettes', () => {
		const approved = new Set(
			[...Object.values(brand), ...Object.values(identity)].map((value) => value.toLowerCase())
		);
		const used = (tokens.match(/#[0-9a-f]{3,8}\b/gi) ?? []).map((value) => value.toLowerCase());

		expect(used.filter((value) => !approved.has(value))).toEqual([]);
	});

	it('maps the identity roles onto its palette', () => {
		for (const mapping of [
			'--sp-surface-base: var(--sp-basalt)',
			'--sp-surface-sheet: var(--sp-basalt-1)',
			'--sp-surface-sheet-floating: color-mix(in srgb, var(--sp-basalt-1) 97%, transparent)',
			'--sp-surface-raised: var(--sp-basalt-2)',
			'--sp-surface-raised-hover: var(--sp-basalt-3)',
			'--sp-chip: color-mix(in srgb, var(--sp-basalt) 88%, transparent)',
			'--sp-text: var(--sp-snow)',
			'--sp-text-muted: var(--sp-snow-muted)',
			'--sp-text-figure: var(--sp-ochre-light)',
			'--sp-link: var(--sp-ice)',
			'--sp-link-rule: color-mix(in srgb, var(--sp-ice) 55%, transparent)',
			'--sp-action: var(--sp-ochre)',
			'--sp-action-hover: var(--sp-ochre-light)',
			'--sp-on-action: var(--sp-ochre-ink)',
			'--sp-focus-ring: var(--sp-ochre)',
			'--sp-state-hover: color-mix(in srgb, var(--sp-snow) 8%, transparent)',
			'--sp-state-current: color-mix(in srgb, var(--sp-snow) 14%, transparent)',
			'--sp-selection: color-mix(in srgb, var(--sp-ochre) 35%, transparent)',
			'--sp-divider: color-mix(in srgb, var(--sp-snow) 13%, transparent)',
			'--sp-divider-strong: color-mix(in srgb, var(--sp-snow) 40%, transparent)'
		]) {
			expect(tokens).toContain(mapping);
		}
	});

	it('defines the motion scale', () => {
		expect(tokens).toContain('--sp-duration-away: 120ms');
		expect(tokens).toContain('--sp-duration-short: 160ms');
		expect(tokens).toContain('--sp-duration-medium: 240ms');
		expect(tokens).toContain('--sp-duration-back: 320ms');
		expect(tokens).toContain('--sp-duration-engrave: 3200ms');
		expect(tokens).toContain('--sp-ease-out: cubic-bezier(0.16, 1, 0.3, 1)');
	});

	it('defines every token a stylesheet references and keeps hex colors out of components', () => {
		const defined = new Set([...tokens.matchAll(/^\s*(--sp-[a-z0-9-]+):/gm)].map((m) => m[1]));
		const components = [...styleSheets(sourceRoot)].filter(
			(file) => path.basename(file) !== 'tokens.css'
		);

		expect(components.length).toBeGreaterThan(0);
		for (const file of components) {
			const css = readFileSync(file, 'utf8');
			const referenced = [...css.matchAll(/var\((--sp-[a-z0-9-]+)\)/g)].map((m) => m[1]);

			expect(
				referenced.filter((name) => !defined.has(name ?? '')),
				file
			).toEqual([]);
			expect(css.match(/#[0-9a-f]{3,8}\b/gi) ?? [], file).toEqual([]);
		}
	});
});

describe('contrast', () => {
	it('clears WCAG AA for the text and control pairs the shell uses', () => {
		for (const background of [brand.ink, brand.stage]) {
			expect(contrast(brand.paper, background), `paper on ${background}`).toBeGreaterThan(7);
			expect(contrast(brand.mist, background), `mist on ${background}`).toBeGreaterThanOrEqual(4.5);
			expect(
				contrast(brand.glacierLight, background),
				`link on ${background}`
			).toBeGreaterThanOrEqual(4.5);
			expect(contrast(brand.paperBright, background), `focus on ${background}`).toBeGreaterThan(3);
		}

		expect(contrast(brand.paperBright, brand.glacier)).toBeGreaterThanOrEqual(4.5);
		expect(contrast(brand.paperBright, brand.glacierDark)).toBeGreaterThanOrEqual(4.5);
	});

	const surfaces = [identity.basalt, identity.basalt1, identity.basalt2, identity.basalt3];

	it('clears WCAG AA for the identity text pairs on every surface', () => {
		for (const surface of surfaces) {
			expect(contrast(identity.snow, surface), `text on ${surface}`).toBeGreaterThan(7);
			for (const [role, color] of [
				['muted text', identity.snowMuted],
				['figure', identity.ochreLight],
				['link', identity.ice]
			] as const) {
				expect(contrast(color, surface), `${role} on ${surface}`).toBeGreaterThanOrEqual(4.5);
			}
		}

		for (const action of [identity.ochre, identity.ochreLight]) {
			expect(contrast(identity.ochreInk, action), `label on ${action}`).toBeGreaterThanOrEqual(4.5);
		}
		expect(contrast(identity.basalt, identity.snow), 'selected view').toBeGreaterThanOrEqual(4.5);
	});

	it('allows ochre as text on the first three surfaces, and on the lightest only as an edge', () => {
		for (const surface of surfaces.slice(0, 3)) {
			expect(contrast(identity.ochre, surface), `ochre on ${surface}`).toBeGreaterThanOrEqual(4.5);
		}
		expect(contrast(identity.ochre, identity.basalt3)).toBeLessThan(4.5);
		expect(contrast(identity.ochre, identity.basalt3)).toBeGreaterThanOrEqual(3);
	});

	it('keeps selected text and pressed controls legible', () => {
		for (const surface of surfaces.slice(0, 3)) {
			const selection = over(identity.ochre, 0.35, surface);
			const pressed = over(identity.snow, 0.08, surface);

			expect(contrast(identity.snow, selection), `selected on ${surface}`).toBeGreaterThanOrEqual(
				4.5
			);
			expect(contrast(identity.snow, pressed), `pressed on ${surface}`).toBeGreaterThanOrEqual(4.5);
			expect(
				contrast(identity.ochreLight, pressed),
				`pressed accent on ${surface}`
			).toBeGreaterThanOrEqual(4.5);
		}
	});

	// What stands behind a plate over the stage is unknown, so both extremes are judged.
	it('keeps every text colour of a plate legible over any ground', () => {
		for (const ground of [white, '#000000']) {
			const plate = over(identity.basalt, 0.88, ground);

			for (const color of [identity.snow, identity.snowMuted, identity.ochreLight]) {
				expect(contrast(color, plate), `${color} over ${ground}`).toBeGreaterThanOrEqual(4.5);
			}
			expect(
				contrast(over(identity.snow, 0.45, plate), plate),
				'disabled glyph is still a mark'
			).toBeGreaterThan(1.5);
		}
	});

	it('gives every mark on the terrain an outline that stands out from any ground', () => {
		for (let level = 0; level < 256; level += 1) {
			const ground = `#${hex(level).repeat(3)}`;
			const best = Math.max(contrast(identity.snow, ground), contrast(identity.basalt, ground));

			expect(best, ground).toBeGreaterThanOrEqual(3);
		}
		expect(contrast(identity.mapMark, identity.basalt)).toBeGreaterThanOrEqual(3);
	});
});
