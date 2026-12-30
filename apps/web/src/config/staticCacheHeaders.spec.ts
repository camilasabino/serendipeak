import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
	IMMUTABLE_CACHE_CONTROL,
	STABLE_NAME_CACHE_CONTROL,
	staticCacheRules,
	staticCacheRulesForEnvironment
} from './staticCacheHeaders';

const CESIUM = '/cesium/1.0.0-0123456789ab/';
const rules = staticCacheRules(CESIUM);
const cacheControl = (rule: (typeof rules)[number]) =>
	rule.headers.find(({ key }) => key === 'Cache-Control')?.value;

// Next's matcher, for the two forms these sources use: a `:path*` tail and a `:file(regex)` segment.
function matches(source: string, path: string): boolean {
	const pattern = source
		.replace(/:path\*$/, '(?:.*)')
		.replace(/:file\((.*)\)$/, '(?:$1)')
		.replace(/favicon\./, 'favicon\\.');

	return new RegExp(`^${pattern}$`).test(path);
}

const policiesFor = (path: string) =>
	rules.filter((rule) => matches(rule.source, path)).map(cacheControl);

describe('static cache rules', () => {
	it('keeps only revisioned files for a year', () => {
		const immutable = rules.filter((rule) => cacheControl(rule) === IMMUTABLE_CACHE_CONTROL);

		expect(IMMUTABLE_CACHE_CONTROL).toBe('public, max-age=31536000, immutable');
		expect(immutable.map((rule) => rule.source)).toEqual([
			`${CESIUM}:path*`,
			'/fonts/:path*',
			'/relief/:path*'
		]);
		expect(policiesFor(`${CESIUM}Workers/decode.js`)).toEqual([IMMUTABLE_CACHE_CONTROL]);
		expect(policiesFor('/cesium/Workers/decode.js')).toEqual([]);
	});

	it('keeps a versioned folder for good and gives every other published file a bounded policy', () => {
		const publicRoot = join(__dirname, '..', '..', 'public');
		const published = readdirSync(publicRoot, { recursive: true, withFileTypes: true })
			.filter((entry) => entry.isFile())
			.map((entry) => join(entry.parentPath, entry.name).slice(publicRoot.length))
			.filter((path) => !path.startsWith('/cesium/') && !path.endsWith('.DS_Store'));

		expect(published.length).toBeGreaterThan(0);
		for (const path of published) {
			const versioned = /^\/(fonts|relief)\//.test(path);

			if (versioned) expect(path).toMatch(/^\/(fonts|relief)\/v\d+\//);
			expect(policiesFor(path), path).toEqual([
				versioned ? IMMUTABLE_CACHE_CONTROL : STABLE_NAME_CACHE_CONTROL
			]);
		}
	});

	it.each(['/', '/about', '/atlas', '/discoveries', '/robots.txt', '/sitemap.xml'])(
		'leaves %s to the policy the page sets',
		(path) => {
			expect(policiesFor(path)).toEqual([]);
		}
	);

	it('applies in production only', () => {
		expect(staticCacheRulesForEnvironment({ NODE_ENV: 'production' }, CESIUM)).toEqual(rules);
		expect(staticCacheRulesForEnvironment({ NODE_ENV: 'development' }, CESIUM)).toEqual([]);
		expect(staticCacheRulesForEnvironment({}, CESIUM)).toEqual([]);
	});
});
