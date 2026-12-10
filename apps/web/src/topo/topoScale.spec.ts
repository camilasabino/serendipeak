import { describe, expect, it } from 'vitest';
import { scaleMaxWidthPx, scaleUnitFor, wordScaleFigure } from './topoScale';

describe('topo scale', () => {
	it('measures in the unit system the reader chose', () => {
		expect(scaleUnitFor('metric')).toBe('metric');
		expect(scaleUnitFor('imperial')).toBe('imperial');
	});

	it('shortens the longest bar on a narrow stage and keeps the wide one otherwise', () => {
		expect(scaleMaxWidthPx(320)).toBe(96);
		expect(scaleMaxWidthPx(559)).toBe(96);
		expect(scaleMaxWidthPx(560)).toBe(120);
		expect(scaleMaxWidthPx(1280)).toBe(120);
	});

	it('uses the wide bar while the stage is unmeasured', () => {
		expect(scaleMaxWidthPx(0)).toBe(120);
	});
});

describe('wordScaleFigure', () => {
	it("leaves MapLibre's figure as it is in English", () => {
		expect(wordScaleFigure('2000\u00a0ft', 'en')).toBe('2000\u00a0ft');
	});

	it.each([
		['500\u00a0m', '500\u00a0m'],
		['2000\u00a0ft', '2\u202f000\u00a0ft'],
		['0.5\u00a0mi', '0,5\u00a0mi']
	])('writes %s the Spanish way', (written, worded) => {
		expect(wordScaleFigure(written, 'es')).toBe(worded);
		expect(wordScaleFigure(worded, 'es')).toBe(worded);
	});
});
