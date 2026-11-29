import { describe, expect, it } from 'vitest';
import { scaleMaxWidthPx, scaleUnitFor } from './topoScale';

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
