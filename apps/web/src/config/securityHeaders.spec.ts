import { describe, expect, it } from 'vitest';
import {
	headerRulesForEnvironment,
	hstsMaxAge,
	InvalidHstsConfigError,
	reportOnlyPolicy,
	securityHeaderRules
} from './securityHeaders';

const API = 'https://api.example.dev/';

function headersOf(source: string): Map<string, string> {
	const rules = securityHeaderRules(API).filter((rule) => rule.source === source);

	return new Map(rules.flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])));
}

describe('site-wide security headers', () => {
	const site = headersOf('/:path*');

	it('forbids sniffing and framing and limits the referrer', () => {
		expect(site.get('X-Content-Type-Options')).toBe('nosniff');
		expect(site.get('X-Frame-Options')).toBe('DENY');
		expect(site.get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
	});

	it('omits HSTS unless a lifetime is configured', () => {
		expect(site.has('Strict-Transport-Security')).toBe(false);
	});

	it('closes every powerful feature except fullscreen', () => {
		const policy = site.get('Permissions-Policy') ?? '';

		expect(policy).toContain('fullscreen=(self)');
		expect(policy).toContain('camera=()');
		expect(policy).toContain('geolocation=()');
		expect(policy).not.toMatch(/=\*/);
	});

	it('enforces only directives that fetch nothing', () => {
		const enforced = site.get('Content-Security-Policy') ?? '';

		expect(enforced).toContain("frame-ancestors 'none'");
		expect(enforced).toContain("object-src 'none'");
		expect(enforced).not.toMatch(/script-src|default-src|connect-src|img-src|worker-src/);
	});
});

describe('HSTS', () => {
	function siteWith(maxAge: number | undefined): Map<string, string> {
		const rules = securityHeaderRules(API, maxAge).filter((rule) => rule.source === '/:path*');

		return new Map(rules.flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])));
	}

	it('sends the configured lifetime on the site-wide rule only, beside the existing headers', () => {
		const site = siteWith(300);

		expect(site.get('Strict-Transport-Security')).toBe('max-age=300');
		expect(site.get('Strict-Transport-Security')).not.toMatch(/includeSubDomains|preload/);
		expect(site.get('X-Content-Type-Options')).toBe('nosniff');
		expect(site.get('X-Frame-Options')).toBe('DENY');
		expect(site.get('Content-Security-Policy')).toContain("frame-ancestors 'none'");
		expect(site.get('Content-Security-Policy-Report-Only')).toBe(reportOnlyPolicy(API));

		const rules = securityHeaderRules(API, 300);
		for (const source of ['/preview', '/editorial/camera', '/api/preview']) {
			const own = rules.find((rule) => rule.source === source);
			expect(own?.headers.some((header) => header.key === 'Strict-Transport-Security')).toBe(false);
		}
	});

	it('sends max-age=0 when that rollback is asked for', () => {
		expect(siteWith(0).get('Strict-Transport-Security')).toBe('max-age=0');
	});

	it.each([undefined, ''])('treats %j as off', (value) => {
		expect(hstsMaxAge(value)).toBeUndefined();
	});

	it.each([
		['0', 0],
		['300', 300],
		['00', 0]
	])('accepts %j', (value, expected) => {
		expect(hstsMaxAge(value)).toBe(expected);
	});

	it.each(['-1', '1.5', 'soon', '300 ', ' 300', '+300', '300; includeSubDomains'])(
		'refuses %j',
		(value) => {
			expect(() => hstsMaxAge(value)).toThrow(InvalidHstsConfigError);
		}
	);

	it('refuses a lifetime that cannot be represented exactly', () => {
		expect(() => hstsMaxAge('9'.repeat(20))).toThrow(InvalidHstsConfigError);
	});
});

describe('header rules for an environment', () => {
	const production = { NODE_ENV: 'production', NEXT_PUBLIC_API_BASE_URL: API };

	it('sends no headers in development, and no HSTS in production until configured', () => {
		expect(headerRulesForEnvironment({ NODE_ENV: 'development' })).toEqual([]);
		expect(headerRulesForEnvironment({ NODE_ENV: 'test' })).toEqual([]);

		const rules = headerRulesForEnvironment(production);
		const site = rules.find((rule) => rule.source === '/:path*');

		expect(site?.headers.some((header) => header.key === 'Strict-Transport-Security')).toBe(false);
		expect(site?.headers.some((header) => header.key === 'Content-Security-Policy')).toBe(true);
	});

	it('bakes a production lifetime, including the zero rollback, into the site-wide rule', () => {
		for (const [value, header] of [
			['300', 'max-age=300'],
			['0', 'max-age=0']
		] as const) {
			const rules = headerRulesForEnvironment({ ...production, SECURE_HSTS_SECONDS: value });
			const matches = rules.flatMap((rule) =>
				rule.headers.filter((item) => item.key === 'Strict-Transport-Security')
			);

			expect(matches).toEqual([{ key: 'Strict-Transport-Security', value: header }]);
		}
	});

	it('refuses a configured lifetime outside production and a malformed one anywhere', () => {
		expect(() =>
			headerRulesForEnvironment({ NODE_ENV: 'development', SECURE_HSTS_SECONDS: '300' })
		).toThrow(InvalidHstsConfigError);
		expect(() => headerRulesForEnvironment({ NODE_ENV: 'test', SECURE_HSTS_SECONDS: '0' })).toThrow(
			InvalidHstsConfigError
		);
		expect(() => headerRulesForEnvironment({ ...production, SECURE_HSTS_SECONDS: 'soon' })).toThrow(
			InvalidHstsConfigError
		);
	});
});

describe('report-only policy', () => {
	const policy = reportOnlyPolicy(API);

	it('covers what Cesium needs without unsafe-eval', () => {
		expect(policy).toContain("script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'");
		expect(policy).toContain("worker-src 'self' blob:");
		expect(policy).not.toContain("'unsafe-eval'");
	});

	it('allows the API origin, not its path', () => {
		expect(policy).toContain("connect-src 'self' https://api.example.dev https://api.cesium.com");
	});

	it('allows the topographic map hosts by exact origin, with no wildcard', () => {
		const connect =
			policy.split('; ').find((directive) => directive.startsWith('connect-src')) ?? '';

		for (const origin of [
			'https://styles.maptoolkit.org',
			'https://tiles.maptoolkit.org',
			'https://icons.maptoolkit.org',
			'https://fonts.maptoolkit.org',
			'https://tiles.mapterhorn.com'
		]) {
			expect(connect.split(' ')).toContain(origin);
		}
		expect(connect).not.toMatch(/maptoolkit\.org\/|\*\.maptoolkit|\*\.mapterhorn/);
	});

	it('survives a missing or malformed API origin', () => {
		expect(reportOnlyPolicy(undefined)).toContain("connect-src 'self' https://api.cesium.com");
		expect(reportOnlyPolicy('nonsense')).toContain("connect-src 'self' https://api.cesium.com");
	});

	it('is sent beside the enforced policy, not in place of it', () => {
		const keys = headersOf('/:path*');

		expect(keys.get('Content-Security-Policy-Report-Only')).toBe(policy);
	});
});

describe('editorial routes', () => {
	it.each(['/preview', '/editorial/camera', '/api/preview'])(
		'%s is unindexed and unstored',
		(route) => {
			const headers = headersOf(route);

			expect(headers.get('X-Robots-Tag')).toBe('noindex, nofollow');
			expect(headers.get('Cache-Control')).toBe('no-store');
		}
	);
});

describe('referrer policy', () => {
	it.each([
		['/preview', 'no-referrer'],
		['/editorial/camera', 'strict-origin']
	])('%s uses %s, after the site-wide rule', (route, policy) => {
		const rules = securityHeaderRules(API);
		const index = (source: string) => rules.findIndex((rule) => rule.source === source);

		expect(headersOf(route).get('Referrer-Policy')).toBe(policy);
		expect(index(route)).toBeGreaterThan(index('/:path*'));
	});

	it('leaves the site-wide policy and the API exchange route unchanged', () => {
		expect(headersOf('/:path*').get('Referrer-Policy')).toBe('strict-origin-when-cross-origin');
		expect(headersOf('/api/preview').has('Referrer-Policy')).toBe(false);
	});
});
