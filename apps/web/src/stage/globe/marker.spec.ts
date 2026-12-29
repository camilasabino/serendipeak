import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import {
	SUMMIT_MARKER_STYLE,
	fitText,
	layoutSummitPill,
	planSummitMarker,
	renderRatio,
	summitMarkerFootprint,
	summitPillMaxContentWidth,
	layoutSummitSign,
	signBoxes,
	signMaxContentWidth
} from './marker';

describe('planSummitMarker', () => {
	it('keeps the canonical summit position and carries the name and the elevation in meters', () => {
		const marker = planSummitMarker({
			slug: 'aconcagua',
			name: 'Aconcagua',
			latitude: -32.65,
			longitude: -70.01,
			elevationMeters: 6961
		});

		expect(marker).toEqual({
			latitude: -32.65,
			longitude: -70.01,
			elevationMeters: 6961,
			name: 'Aconcagua'
		});
	});
});

describe('summit marker style', () => {
	const tokens = readFileSync(path.join(__dirname, '../../shell/tokens.css'), 'utf8');
	const token = (name: string) =>
		new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1]?.trim().replace(/\s+/g, ' ');

	it('mirrors the colours and faces of the design tokens it cannot read', () => {
		const { colors, family } = SUMMIT_MARKER_STYLE;

		expect(colors.basalt).toBe(token('--sp-basalt'));
		expect(colors.snow).toBe(token('--sp-snow'));
		expect(colors.figure).toBe(token('--sp-ochre-light'));
		expect(colors.mark).toBe(token('--sp-map-mark'));
		expect(family).toBe(token('--sp-face-ui'));
	});
});

describe('presented summit style', () => {
	const css = readFileSync(
		path.join(__dirname, '../../topo/maplibre/SummitMarker.module.css'),
		'utf8'
	);
	const rule = (selector: string) =>
		new RegExp(`\\.${selector}\\s*{([^}]*)}`).exec(css)?.[1]?.replace(/\s+/g, ' ') ?? '';
	const tokens = readFileSync(path.join(__dirname, '../../shell/tokens.css'), 'utf8');
	const pixels = (name: string) =>
		Number(new RegExp(`${name}:\\s*([\\d.]+)rem;`).exec(tokens)?.[1]) * 16;
	const weight = (name: string) => Number(new RegExp(`${name}:\\s*(\\d+);`).exec(tokens)?.[1]);

	it('draws the sign of the topographic map marker', () => {
		const { sign, labelOffsetPixels } = SUMMIT_MARKER_STYLE;
		const markerHalfHeight = (Number(/height: ([\d.]+)rem/.exec(rule('summit'))?.[1]) * 16) / 2;
		const plateFoot = Number(/bottom: calc\(100% \+ (\d+)px\)/.exec(rule('pill'))?.[1]);

		expect(markerHalfHeight + plateFoot).toBe(labelOffsetPixels + sign.leader);
		expect(rule('pill::after')).toContain(`height: ${sign.leader}px`);
		expect(rule('pill')).toContain('padding: var(--sp-space-1h) var(--sp-space-3h)');
		expect(sign.paddingX).toBe(pixels('--sp-space-3h'));
		expect(rule('pill')).toContain(`inset 0 -${sign.edge}px var(--sp-map-mark)`);
		expect(rule('name')).toContain('font-size: var(--sp-size-ui)');
		expect(rule('name')).toContain('font-weight: var(--sp-weight-heading)');
		expect(sign.name).toEqual({
			size: pixels('--sp-size-ui'),
			weight: weight('--sp-weight-heading')
		});
		expect(rule('elevation')).toContain('font-size: var(--sp-size-small)');
		expect(rule('elevation')).toContain('font-weight: var(--sp-weight-figure)');
		expect(sign.elevation).toEqual({
			size: pixels('--sp-size-small'),
			weight: weight('--sp-weight-figure')
		});
	});
});

describe('atlas pill size', () => {
	it('is as tall as a nearby chip and sets its type at chip sizes', () => {
		const nearby = readFileSync(
			path.join(__dirname, '../../nearby/NearbyIndicators.module.css'),
			'utf8'
		);
		const chipRem = Number(/\.chip\s*{[^}]*min-height:\s*([\d.]+)rem/.exec(nearby)?.[1]);
		const { height, name, elevation } = SUMMIT_MARKER_STYLE.pill;

		expect(height).toBe(chipRem * 16);
		expect([name.size, elevation.size]).toEqual([14, 13]);
	});
});

describe('layoutSummitPill', () => {
	const measure = (text: string, part: 'name' | 'elevation') =>
		text.length * (part === 'name' ? 10 : 7);

	it('sizes the pill from the measured text and the padding, gap and shadow room', () => {
		const { paddingLeft, paddingRight, gap, height, shadow } = SUMMIT_MARKER_STYLE.pill;
		const layout = layoutSummitPill(measure, 'Matterhorn', '4,478 m');

		expect(layout.name).toBe('Matterhorn');
		expect(layout.pillWidth).toBe(Math.ceil(paddingLeft + 100 + gap + 49 + paddingRight));
		expect(layout.imageWidth).toBe(layout.pillWidth + 2 * shadow.blur);
		expect(layout.imageHeight).toBe(height + layout.padding.top + layout.padding.bottom);
		expect(layout.nameX).toBe(layout.padding.left + paddingLeft);
		expect(layout.elevationX).toBe(layout.nameX + 100 + gap);
	});

	it('shortens a name that would not fit instead of clipping it', () => {
		const { maxContentWidth, paddingLeft, paddingRight } = SUMMIT_MARKER_STYLE.pill;
		const layout = layoutSummitPill(measure, 'A'.repeat(80), '8,849 m');

		expect(layout.name.endsWith('…')).toBe(true);
		expect(layout.pillWidth).toBeLessThanOrEqual(
			Math.ceil(maxContentWidth + paddingLeft + paddingRight)
		);
	});

	it('shortens to the width it is given, keeping the elevation whole', () => {
		const { paddingLeft, paddingRight } = SUMMIT_MARKER_STYLE.pill;
		const layout = layoutSummitPill(measure, 'Piton de la Fournaise', '2,632 m', 170);

		expect(layout.name.endsWith('…')).toBe(true);
		expect(layout.pillWidth).toBeLessThanOrEqual(Math.ceil(170 + paddingLeft + paddingRight));
		expect(layout.elevationX).toBeGreaterThan(layout.nameX);
	});
});

describe('layoutSummitSign', () => {
	const measure = (text: string, _part: 'name' | 'elevation', size: number) =>
		text.length * size * 0.6;
	const { sign } = SUMMIT_MARKER_STYLE;

	it('sets the name and the elevation at full size on a plate over its leader', () => {
		const layout = layoutSummitSign(measure, 'Toubkal', '4,167 m');

		expect(layout).toMatchObject({
			name: 'Toubkal',
			nameSize: sign.name.size,
			elevationSize: sign.elevation.size
		});
		expect(layout.imageWidth).toBe(layout.plateWidth + 2 * layout.padding);
		expect(layout.imageHeight).toBe(sign.height + sign.leader + 2 * layout.padding);
		expect(layout.nameX).toBe(layout.padding + sign.paddingX);
		expect(layout.elevationX - layout.nameX).toBeCloseTo(
			measure('Toubkal', 'name', sign.name.size) + sign.gap,
			6
		);
	});

	it('steps a long name down in size before cutting it', () => {
		const layout = layoutSummitSign(measure, 'Piton de la Fournaise', '2,632 m', 240);

		expect(layout.name).toBe('Piton de la Fournaise');
		expect(layout.nameSize).toBeLessThan(sign.name.size);
		expect(layout.nameSize).toBeGreaterThanOrEqual(sign.name.size * sign.smallestScale);
	});

	it('cuts a name that does not fit at its smallest, keeping the elevation whole and readable', () => {
		const layout = layoutSummitSign(measure, 'Piton de la Fournaise', '2,632 m', 170);

		expect(layout.name.endsWith('…')).toBe(true);
		expect(layout.nameSize).toBeCloseTo(sign.name.size * sign.smallestScale, 6);
		expect(layout.elevationSize).toBeGreaterThanOrEqual(sign.smallestElevation);
		expect(layout.plateWidth).toBeLessThanOrEqual(170 + 2 * sign.paddingX);
	});

	it('keeps the sign between the control columns on phone-wide stages', () => {
		for (const stage of [320, 375, 390]) {
			expect(signMaxContentWidth(stage) + 2 * sign.paddingX).toBeLessThanOrEqual(
				stage - 2 * 3.75 * 16
			);
		}
		expect(signMaxContentWidth(960)).toBe(sign.maxContentWidth);
	});
});

describe('summitPillMaxContentWidth', () => {
	const { maxContentWidth, minContentWidth, paddingLeft, paddingRight } = SUMMIT_MARKER_STYLE.pill;
	const columns = 2 * 3.75 * 16;

	it('leaves the full width wherever the control columns leave room for it', () => {
		for (const stage of [448, 624, 960, 1440]) {
			expect(summitPillMaxContentWidth(stage)).toBe(maxContentWidth);
		}
	});

	it('keeps the pill between the control columns on phone-wide stages', () => {
		for (const stage of [320, 375, 390]) {
			const pill = summitPillMaxContentWidth(stage) + paddingLeft + paddingRight;

			expect(pill).toBeLessThanOrEqual(stage - columns);
			expect(summitPillMaxContentWidth(stage)).toBeLessThan(maxContentWidth);
		}
	});

	it('grows the control columns with the root font size', () => {
		expect(summitPillMaxContentWidth(390, 20)).toBeLessThan(summitPillMaxContentWidth(390, 16));
	});

	it('never shrinks below a readable run, and ignores a stage that is not measured', () => {
		expect(summitPillMaxContentWidth(200)).toBe(minContentWidth);
		expect(summitPillMaxContentWidth(0)).toBe(maxContentWidth);
		expect(summitPillMaxContentWidth(Number.NaN)).toBe(maxContentWidth);
	});
});

describe('fitText', () => {
	const measure = (text: string) => text.length * 10;

	it('keeps text that fits and ends a longer one in an ellipsis within the width', () => {
		expect(fitText('Aconcagua', 90, measure)).toBe('Aconcagua');
		expect(fitText('Aoraki / Mount Cook', 100, measure)).toBe('Aoraki /…');
	});

	it('never splits a character and always keeps at least one', () => {
		expect(fitText('𝒜𝒜𝒜𝒜', 30, (text) => Array.from(text).length * 10)).toBe('𝒜𝒜…');
		expect(fitText('Mont Blanc', 0, measure)).toBe('M…');
	});
});

describe('renderRatio', () => {
	it('is the drawing buffer density, between one and three, and one when unknown', () => {
		expect(renderRatio({ width: 1000, clientWidth: 1000 })).toBe(1);
		expect(renderRatio({ width: 2000, clientWidth: 1000 })).toBe(2);
		expect(renderRatio({ width: 5000, clientWidth: 1000 })).toBe(3);
		expect(renderRatio({ width: 500, clientWidth: 1000 })).toBe(1);
		expect(renderRatio({ width: 1000, clientWidth: 0 })).toBe(1);
	});
});

describe('summitMarkerFootprint', () => {
	const { labelOffsetPixels, sign } = SUMMIT_MARKER_STYLE;

	it('covers the widest plate the stage allows, and the leader and mark under it', () => {
		const [plate, stem] = summitMarkerFootprint({ x: 480, y: 300 }, 960, 16);
		const foot = 300 - labelOffsetPixels - sign.leader;

		expect(plate!.right - plate!.left).toBe(signMaxContentWidth(960) + 2 * sign.paddingX);
		expect((plate!.left + plate!.right) / 2).toBe(480);
		expect([plate!.top, plate!.bottom]).toEqual([foot - sign.height, foot]);
		expect(stem!.top).toBe(foot);
		expect(stem!.bottom).toBeGreaterThan(300);
	});

	it('leaves the ground beside the leader free', () => {
		const [plate, stem] = summitMarkerFootprint({ x: 480, y: 300 }, 960, 16);

		expect(stem!.right - stem!.left).toBeLessThan((plate!.right - plate!.left) / 4);
	});

	it('narrows with the stage, as the sign does', () => {
		const width = (stage: number) => {
			const [plate] = summitMarkerFootprint({ x: 160, y: 200 }, stage, 16);
			return plate!.right - plate!.left;
		};

		expect(width(320)).toBeLessThan(width(960));
	});
});

describe('signBoxes', () => {
	it('tells the mark, which never gives way, from the plate and the leader over it', () => {
		const { plate, stem, mark } = signBoxes({ x: 100, y: 200 }, 80);

		expect([plate.left, plate.right]).toEqual([60, 140]);
		expect(mark.top).toBeGreaterThan(stem.top);
		expect(mark.bottom).toBe(stem.bottom);
	});
});
