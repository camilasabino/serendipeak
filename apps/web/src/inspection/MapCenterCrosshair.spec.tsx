import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MapCenterCrosshair } from './MapCenterCrosshair';

describe('MapCenterCrosshair', () => {
	it('marks the middle of the map only while a tool is taking places', () => {
		const shown = (value: boolean) =>
			renderToStaticMarkup(<MapCenterCrosshair shown={value} />).includes('<svg');

		expect(shown(true)).toBe(true);
		expect(shown(false)).toBe(false);
	});

	it('is hidden from assistive technology', () => {
		expect(renderToStaticMarkup(<MapCenterCrosshair shown />)).toContain('aria-hidden="true"');
	});
});
