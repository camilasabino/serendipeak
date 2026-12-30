import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MAP_LABELS } from './mapLabels';

const tokens = readFileSync(path.join(__dirname, 'shell/tokens.css'), 'utf8');
const token = (name: string) => new RegExp(`${name}:\\s*([^;]+);`).exec(tokens)?.[1];

describe('MAP_LABELS', () => {
	it('mirrors the palette the canvas cannot read', () => {
		expect(MAP_LABELS.ink).toBe(token('--sp-basalt'));
		expect(MAP_LABELS.paper).toBe(token('--sp-snow'));
		expect(MAP_LABELS.figure).toBe(token('--sp-ochre-light'));
		expect(MAP_LABELS.mark).toBe(token('--sp-map-mark'));
		expect(MAP_LABELS.line).toBe(token('--sp-ochre'));
	});

	it('sets its type at the scale of the interface', () => {
		const pixels = (name: string) => Number.parseFloat(token(name) ?? '') * 16;
		const { sign, plate } = MAP_LABELS;

		expect(sign.name.size).toBe(pixels('--sp-size-ui'));
		expect(sign.elevation.size).toBe(pixels('--sp-size-small'));
		expect(plate.size).toBe(pixels('--sp-size-caption'));
		expect(`${sign.name.weight}`).toBe(token('--sp-weight-heading'));
		expect(`${sign.elevation.weight}`).toBe(token('--sp-weight-figure'));
		expect(`${plate.weight}`).toBe(token('--sp-weight-heading'));
	});
});
