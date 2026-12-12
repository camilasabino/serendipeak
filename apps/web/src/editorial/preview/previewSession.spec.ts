import { describe, expect, it } from 'vitest';
import { hasPreviewSession } from './previewSession';

const cookies = (...names: string[]) => ({ has: (name: string) => names.includes(name) });

describe('hasPreviewSession', () => {
	it('is true when both Preview Mode cookies are there', () => {
		expect(hasPreviewSession(cookies('__prerender_bypass', '__next_preview_data'))).toBe(true);
	});

	it.each([
		['neither', []],
		['only the bypass cookie', ['__prerender_bypass']],
		['only the data cookie', ['__next_preview_data']],
		['lookalikes', ['prerender_bypass', 'preview', 'NEXT_LOCALE']]
	])('is false with %s', (_name, names) => {
		expect(hasPreviewSession(cookies(...names))).toBe(false);
	});
});
