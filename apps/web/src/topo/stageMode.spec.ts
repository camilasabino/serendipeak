import { describe, expect, it } from 'vitest';
import { stageModeFor } from './stageMode';

describe('stageModeFor', () => {
	it('shows the 3D stage until the reader picks the map', () => {
		expect(stageModeFor('terrain', true)).toBe('terrain');
	});

	it('shows the map the reader picked, whichever mountain is presented', () => {
		expect(stageModeFor('topo', true)).toBe('topo');
	});

	it('never shows the map without a presented mountain, as on the atlas', () => {
		expect(stageModeFor('topo', false)).toBe('terrain');
	});
});
