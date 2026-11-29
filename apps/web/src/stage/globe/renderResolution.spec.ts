import { describe, expect, it } from 'vitest';
import { MAX_RENDER_PIXEL_RATIO, renderPixelRatio, scaleFontPixels } from './renderResolution';

describe('renderPixelRatio', () => {
	it('follows the display up to the cap', () => {
		expect(renderPixelRatio(1)).toBe(1);
		expect(renderPixelRatio(1.25)).toBe(1.25);
		expect(renderPixelRatio(2)).toBe(2);
	});

	it('never renders denser than the cap, so a 3x phone does not pay for 9x the pixels', () => {
		expect(renderPixelRatio(3)).toBe(MAX_RENDER_PIXEL_RATIO);
		expect(renderPixelRatio(4.5)).toBe(MAX_RENDER_PIXEL_RATIO);
	});

	it('never renders below one pixel per CSS pixel, and ignores a ratio it cannot read', () => {
		expect(renderPixelRatio(0.75)).toBe(1);
		expect(renderPixelRatio(0)).toBe(1);
		expect(renderPixelRatio(Number.NaN)).toBe(1);
		expect(renderPixelRatio(undefined as unknown as number)).toBe(1);
	});
});

describe('scaleFontPixels', () => {
	it('multiplies the size and leaves the rest of the shorthand alone', () => {
		expect(scaleFontPixels('500 13px system-ui, sans-serif', 2)).toBe(
			'500 26px system-ui, sans-serif'
		);
		expect(scaleFontPixels('500 13px system-ui, sans-serif', 1)).toBe(
			'500 13px system-ui, sans-serif'
		);
		expect(scaleFontPixels('italic 600 12.5px/1.2 serif', 1.5)).toBe(
			'italic 600 18.75px/1.2 serif'
		);
	});
});
