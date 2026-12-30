import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import profiles from './profiles.json';
import { drawingsOf, mapDrawingUrls, smallPlanUrl } from './reliefs';

const published = (url: string) => existsSync(new URL(`../../public${url}`, import.meta.url));

describe('relief drawings', () => {
	it.each([undefined, ...Object.keys(profiles)])('has every file it names for %s', (slug) => {
		const urls = [...drawingsOf(slug).map(({ hachures }) => hachures), ...mapDrawingUrls(slug)];

		expect(urls.filter((url) => !published(url))).toEqual([]);
		expect(slug === undefined || published(smallPlanUrl(slug))).toBe(true);
	});

	it('gives a map everything it draws: the same mountain, or the planet on a flat sheet', () => {
		expect(mapDrawingUrls('k2')).toEqual(['/relief/v1/plan/k2.avif', '/relief/v1/contours/k2.svg']);
		expect(mapDrawingUrls(undefined)).toEqual([
			'/relief/v1/planet/sheet.avif',
			'/relief/v1/planet/contours.svg'
		]);
	});
});
