import type { HeaderRule } from './securityHeaders';

// Safe only for addresses that change whenever their content does.
export const IMMUTABLE_CACHE_CONTROL = 'public, max-age=31536000, immutable';

// Brand marks, favicons and the About photographs keep their names when they are redrawn, and
// other sites link to some of them. A day of reuse, then a week in which the old copy is shown
// while a fresh one is fetched, bounds how long a replaced file can linger.
export const STABLE_NAME_CACHE_CONTROL = 'public, max-age=86400, stale-while-revalidate=604800';

// Extensions are listed so that the /about page keeps the policy it sets for itself.
const STABLE_NAME_SOURCES = [
	'/brand/:file([^/]+\\.(?:png|svg|ico))',
	'/about/:file([^/]+\\.webp)',
	'/favicon.ico'
];

// The fonts and the relief drawings live in folders named after their version: a redrawn set goes
// to a new folder, so an address never changes its content.
const VERSIONED_SOURCES = ['/fonts/:path*', '/relief/:path*'];

function cacheRule(source: string, value: string): HeaderRule {
	return { source, headers: [{ key: 'Cache-Control', value }] };
}

export function staticCacheRules(cesiumBaseUrl: string): HeaderRule[] {
	return [
		cacheRule(`${cesiumBaseUrl}:path*`, IMMUTABLE_CACHE_CONTROL),
		...VERSIONED_SOURCES.map((source) => cacheRule(source, IMMUTABLE_CACHE_CONTROL)),
		...STABLE_NAME_SOURCES.map((source) => cacheRule(source, STABLE_NAME_CACHE_CONTROL))
	];
}

// The development server rebuilds files in place, so it keeps Next's revalidate-always default.
export function staticCacheRulesForEnvironment(
	env: { NODE_ENV?: string },
	cesiumBaseUrl: string
): HeaderRule[] {
	return env.NODE_ENV === 'production' ? staticCacheRules(cesiumBaseUrl) : [];
}
