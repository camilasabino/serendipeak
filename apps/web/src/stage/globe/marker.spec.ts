import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { ATLAS_MARKER_STYLE } from './atlasMarkers';
import {
	MARKER_LABEL_PLATE,
	SUMMIT_MARKER_STYLE,
	fitText,
	layoutSummitPill,
	planSummitMarker,
	renderRatio,
	summitMarkerFootprint,
	summitPillMaxContentWidth,
	layoutPresentedPill,
	presentedDiscRadius,
	presentedPillGeometry,
	presentedPillMaxContentWidth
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
		const { colors, pill } = SUMMIT_MARKER_STYLE;

		expect(colors.basalt).toBe(token('--sp-basalt'));
		expect(colors.snow).toBe(token('--sp-snow'));
		expect(colors.copper).toBe(token('--sp-copper'));
		expect(pill.name.family).toBe(token('--sp-face-display'));
		expect(pill.elevation.family).toBe(token('--sp-face-ui'));
		expect(token('--sp-geo-plate-ring')).toContain(`snow) ${pill.ringAlpha * 100}%`);
	});

	it('draws the atlas plate, text and outline in the same tokens', () => {
		expect(MARKER_LABEL_PLATE.color).toBe(token('--sp-basalt'));
		expect(ATLAS_MARKER_STYLE.labelColor).toBe(token('--sp-snow'));
		expect(ATLAS_MARKER_STYLE.outlineColor).toBe(token('--sp-basalt'));
	});
});

describe('presented summit style', () => {
	const css = readFileSync(
		path.join(__dirname, '../../topo/maplibre/SummitMarker.module.css'),
		'utf8'
	);
	const rule = (selector: string) =>
		new RegExp(`\\.${selector}\\s*{([^}]*)}`).exec(css)?.[1]?.replace(/\s+/g, ' ') ?? '';
	const rem = (value: number) => `${value / 16}rem`;
	const tokens = readFileSync(path.join(__dirname, '../../shell/tokens.css'), 'utf8');
	const token = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1] ?? '';

	it('keeps the topographic map marker as its source of truth', () => {
		const { disc, pill } = SUMMIT_MARKER_STYLE.summit;

		expect(rule('summit')).toContain(`width: ${rem(2 * (disc.radius + disc.ringWidth))}`);
		expect(rule('summit')).toContain(`border: ${disc.ringWidth}px solid var(--sp-snow)`);
		expect(rule('summit')).toContain(`0 0 0 ${disc.haloWidth}px var(--sp-basalt)`);
		expect(rule('summit')).toContain(
			`0 ${disc.shadow.offsetY}px 6px -1px rgb(0 0 0 / ${disc.shadow.alpha * 100}%)`
		);
		expect(rule('pill')).toContain(`bottom: calc(100% + ${rem(6)})`);
		expect(rule('pill')).toContain(`gap: ${rem(pill.gap)}`);
		expect(rule('pill')).toContain(`padding: ${rem(pill.paddingY)} ${rem(pill.paddingX)}`);
		expect(rule('pill')).toContain(`border: ${pill.borderWidth}px solid var(--sp-chip-rule)`);
		expect(rule('pill')).toContain(`border-radius: ${pill.radius}px`);
		expect(rule('pill')).toContain(`basalt) ${pill.backgroundAlpha * 100}%`);
		expect(rule('pill')).toContain(`line-height: ${pill.lineHeightEm}`);
		expect(rule('name')).toContain(`font-size: ${rem(pill.name.sizePixels)}`);
		expect(rule('name')).toContain(`font-weight: ${pill.name.weight}`);
		expect(rule('elevation')).toContain(`font-size: ${rem(pill.elevation.sizePixels)}`);
		expect(token('--sp-chip-rule')).toContain(`snow) ${Math.round(pill.ringAlpha * 100)}%`);
		expect(SUMMIT_MARKER_STYLE.labelOffsetPixels).toBe(disc.radius + 6);
	});
});

describe('atlas pill size', () => {
	it('is as tall as a nearby chip and sets its type at the chip scale', () => {
		const nearby = readFileSync(
			path.join(__dirname, '../../nearby/NearbyIndicators.module.css'),
			'utf8'
		);
		const chipRem = Number(/\.chip\s*{[^}]*min-height:\s*([\d.]+)rem/.exec(nearby)?.[1]);
		const { height, name, elevation } = SUMMIT_MARKER_STYLE.pill;

		expect(height).toBe(chipRem * 16);
		expect(name.sizePixels).toBe(13);
		expect(elevation.sizePixels).toBe(11);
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

describe('presented summit pill', () => {
	it('is as tall as a nearby chip, whose 2 rem minimum height it must not fall short of', () => {
		const nearby = readFileSync(
			path.join(__dirname, '../../nearby/NearbyIndicators.module.css'),
			'utf8'
		);
		const chipHeight = Number(/\.chip\s*{[^}]*min-height:\s*([\d.]+)rem/.exec(nearby)?.[1]) * 16;

		expect(chipHeight).toBe(32);
		expect(presentedPillGeometry().height).toBeGreaterThanOrEqual(chipHeight - 0.1);
		expect(presentedPillGeometry().height).toBeLessThanOrEqual(chipHeight + 0.1);
	});

	const measure = (text: string, part: 'name' | 'elevation') =>
		text.length * (part === 'name' ? 10 : 7);

	it('is the topographic marker: a text line inside its padding and border, name then elevation', () => {
		const { gap } = SUMMIT_MARKER_STYLE.summit.pill;
		const { height, paddingLeft, paddingRight } = presentedPillGeometry();
		const layout = layoutPresentedPill(measure, 'Toubkal', '4,167 m');

		expect(height).toBeCloseTo(13 * 1.15 + 2 * (7.5 + 1), 6);
		expect(layout.pillWidth).toBe(Math.ceil(paddingLeft + 70 + gap + 49 + paddingRight));
		expect(layout.nameX).toBe(layout.padding.left + paddingLeft);
		expect(layout.elevationX - layout.nameX).toBeCloseTo(70 + gap, 6);
		expect(layout.imageHeight).toBe(height + layout.padding.top + layout.padding.bottom);
	});

	it('shortens a name to the width it is given, keeping the elevation whole', () => {
		const { paddingLeft, paddingRight } = presentedPillGeometry();
		const layout = layoutPresentedPill(measure, 'Piton de la Fournaise', '2,632 m', 170);

		expect(layout.name.endsWith('…')).toBe(true);
		expect(layout.pillWidth).toBeLessThanOrEqual(Math.ceil(170 + paddingLeft + paddingRight));
	});

	it('keeps the pill between the control columns on phone-wide stages', () => {
		const { paddingLeft, paddingRight } = presentedPillGeometry();

		for (const stage of [320, 375, 390]) {
			const width = presentedPillMaxContentWidth(stage) + paddingLeft + paddingRight;

			expect(width).toBeLessThanOrEqual(stage - 2 * 3.75 * 16);
		}
		expect(presentedPillMaxContentWidth(960)).toBe(SUMMIT_MARKER_STYLE.summit.pill.maxContentWidth);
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
	it('covers the disc and the widest pill the stage allows, centred above the summit', () => {
		const { height, paddingLeft, paddingRight } = presentedPillGeometry();
		const pillWidth = presentedPillMaxContentWidth(960, 16) + paddingLeft + paddingRight;

		const box = summitMarkerFootprint({ x: 480, y: 300 }, 960, 16);

		expect(box.right - box.left).toBeCloseTo(pillWidth, 6);
		expect((box.left + box.right) / 2).toBeCloseTo(480, 6);
		expect(box.top).toBeCloseTo(300 - SUMMIT_MARKER_STYLE.labelOffsetPixels - height, 6);
		expect(box.bottom).toBeCloseTo(300 + presentedDiscRadius(), 6);
	});

	it('narrows with the stage, as the pill does', () => {
		const wide = summitMarkerFootprint({ x: 160, y: 200 }, 960, 16);
		const narrow = summitMarkerFootprint({ x: 160, y: 200 }, 320, 16);

		expect(narrow.right - narrow.left).toBeLessThan(wide.right - wide.left);
	});
});
