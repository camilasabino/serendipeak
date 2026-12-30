import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidImageryModeError } from './globe/imagery';

const create = vi.hoisted(() => vi.fn());

vi.mock('./globe/cesium/CesiumGlobeScene', () => ({ CesiumGlobeScene: { create } }));

import { cesiumSceneFactory } from './cesiumSceneFactory';

const ELEMENTS = {
	viewport: { name: 'viewport' } as unknown as HTMLElement
};

function serveFrom(hostname: string) {
	vi.stubGlobal('window', { location: { hostname } });
}

afterEach(() => {
	vi.unstubAllGlobals();
});

beforeEach(() => {
	serveFrom('serendipeak.com');
	create.mockReset();
	create.mockResolvedValue({ name: 'scene' });
});

type Config = Parameters<typeof cesiumSceneFactory>[0];

function createScene(config: Omit<Config, 'surface'> & Partial<Pick<Config, 'surface'>>) {
	return cesiumSceneFactory({ surface: 'public', ...config })(ELEMENTS);
}

describe('cesiumSceneFactory', () => {
	it('creates the scene in the viewport with the token and signal', async () => {
		const signal = new AbortController().signal;

		await createScene({ isDevelopment: false, imageryMode: null })('ion-token', signal);

		expect(create).toHaveBeenCalledTimes(1);
		expect(create).toHaveBeenCalledWith(
			ELEMENTS.viewport,
			expect.objectContaining({ ionToken: 'ion-token' }),
			signal
		);
	});

	it.each([
		['production default', false, null, 'world'],
		['development default', true, null, 'sentinel2'],
		['explicit mode in production', false, 'sentinel2', 'sentinel2'],
		['explicit none in development', true, 'none', 'none']
	])('resolves the imagery mode: %s', async (_name, isDevelopment, configured, expected) => {
		await createScene({ isDevelopment, imageryMode: configured })(
			'ion-token',
			new AbortController().signal
		);

		expect(create.mock.calls[0]?.[1]).toMatchObject({ imageryMode: expected });
	});

	it.each([
		['a public page on a local preview', 'public', 'localhost', 'sentinel2'],
		['a public page in production', 'public', 'serendipeak.com', 'world'],
		['the camera editor on a local preview', 'camera-editor', 'localhost', 'world']
	] as const)('resolves %s from the host it is served from', async (_name, surface, host, mode) => {
		serveFrom(host);

		await createScene({ surface, isDevelopment: false, imageryMode: null })(
			'ion-token',
			new AbortController().signal
		);

		expect(create.mock.calls[0]?.[1]).toMatchObject({ imageryMode: mode });
	});

	it('rejects an invalid imagery mode before any scene is created', async () => {
		const attempt = createScene({ isDevelopment: false, imageryMode: 'satellite' })(
			'ion-token',
			new AbortController().signal
		);

		await expect(attempt).rejects.toBeInstanceOf(InvalidImageryModeError);
		expect(create).not.toHaveBeenCalled();
	});

	it('does not expose camera diagnostics unless the build flag is set', async () => {
		await createScene({ isDevelopment: false, imageryMode: null })(
			'ion-token',
			new AbortController().signal
		);

		expect(create.mock.calls[0]?.[1].exposeCameraReading).toBeUndefined();
	});
});
