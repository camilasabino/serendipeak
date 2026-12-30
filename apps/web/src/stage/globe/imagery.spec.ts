import { describe, it, expect, vi } from 'vitest';
import {
	InvalidImageryModeError,
	SENTINEL2_ASSET_ID,
	createBaseLayer,
	imageryStatus,
	type ImageryContext,
	resolveImageryMode
} from './imagery';

describe('resolveImageryMode', () => {
	function resolve(context: Partial<ImageryContext> = {}) {
		return resolveImageryMode({
			surface: 'public',
			isDevelopment: false,
			hostname: 'serendipeak.com',
			...context
		});
	}

	it('defaults to Sentinel-2 in development', () => {
		expect(resolve({ isDevelopment: true })).toBe('sentinel2');
		expect(resolve({ isDevelopment: true, configured: '' })).toBe('sentinel2');
		expect(resolve({ isDevelopment: true, configured: '   ' })).toBe('sentinel2');
	});

	it.each(['serendipeak.com', 'web.up.railway.app', '172.32.0.1', '8.8.8.8', '10.example.com'])(
		'defaults to World Imagery on the deployed host %s',
		(hostname) => {
			expect(resolve({ hostname })).toBe('world');
			expect(resolve({ hostname, configured: '' })).toBe('world');
		}
	);

	it.each([
		'localhost',
		'app.localhost',
		'127.0.0.1',
		'[::1]',
		'10.0.0.5',
		'172.16.0.1',
		'172.31.255.1',
		'192.168.0.10',
		'my-mac.local'
	])('defaults to Sentinel-2 on a production build previewed on %s', (hostname) => {
		expect(resolve({ hostname })).toBe('sentinel2');
	});

	it.each(['sentinel2', 'world', 'none'] as const)(
		'honors an explicit %s override on public pages',
		(mode) => {
			expect(resolve({ isDevelopment: true, configured: mode })).toBe(mode);
			expect(resolve({ hostname: 'localhost', configured: mode })).toBe(mode);
			expect(resolve({ configured: mode })).toBe(mode);
		}
	);

	it.each([undefined, 'sentinel2', 'none', 'bing'])(
		'uses World Imagery in the camera editor whatever is configured: %s',
		(configured) => {
			const context = { surface: 'camera-editor', configured } as const;

			expect(resolve({ ...context, isDevelopment: true, hostname: 'localhost' })).toBe('world');
			expect(resolve(context)).toBe('world');
		}
	);

	it('trims the configured value', () => {
		expect(resolve({ isDevelopment: true, configured: ' world ' })).toBe('world');
	});

	it.each(['bing', 'World', 'sentinel-2', 'true'])('rejects the invalid value %s', (configured) => {
		expect(() => resolve({ isDevelopment: true, configured })).toThrow(InvalidImageryModeError);
		expect(() => resolve({ configured })).toThrow(InvalidImageryModeError);
	});

	it('names the accepted values in the error', () => {
		expect(() => resolve({ configured: 'bing' })).toThrow(/sentinel2, world, none/);
		expect(() => resolve({ configured: 'bing' })).toThrow(/^NEXT_PUBLIC_CESIUM_IMAGERY_MODE /);
	});
});

describe('imageryStatus', () => {
	it('labels production imagery and notes the session cost', () => {
		expect(imageryStatus('world')).toEqual({
			label: 'Imagery: Production',
			note: 'Production imagery · reloads may consume imagery sessions'
		});
	});

	it('labels Sentinel-2 and none without a note', () => {
		expect(imageryStatus('sentinel2')).toEqual({ label: 'Imagery: Sentinel-2' });
		expect(imageryStatus('none')).toEqual({ label: 'Imagery: None' });
	});
});

describe('createBaseLayer', () => {
	function sources() {
		return {
			sentinel2: vi.fn(() => 'sentinel2-layer'),
			world: vi.fn(() => 'world-layer')
		};
	}

	it('creates only the Sentinel-2 layer in sentinel2 mode', () => {
		const available = sources();

		expect(createBaseLayer('sentinel2', available)).toBe('sentinel2-layer');
		expect(available.sentinel2).toHaveBeenCalledTimes(1);
		expect(available.world).not.toHaveBeenCalled();
	});

	it('creates only the World Imagery layer in world mode', () => {
		const available = sources();

		expect(createBaseLayer('world', available)).toBe('world-layer');
		expect(available.world).toHaveBeenCalledTimes(1);
		expect(available.sentinel2).not.toHaveBeenCalled();
	});

	it('creates no layer in none mode', () => {
		const available = sources();

		expect(createBaseLayer('none', available)).toBe(false);
		expect(available.sentinel2).not.toHaveBeenCalled();
		expect(available.world).not.toHaveBeenCalled();
	});

	it('never falls back to World Imagery when Sentinel-2 fails', () => {
		const available = sources();
		available.sentinel2.mockImplementation(() => {
			throw new Error('asset unavailable');
		});

		expect(() => createBaseLayer('sentinel2', available)).toThrow('asset unavailable');
		expect(available.world).not.toHaveBeenCalled();
	});

	it('uses the documented Sentinel-2 asset', () => {
		expect(SENTINEL2_ASSET_ID).toBe(3954);
	});
});
