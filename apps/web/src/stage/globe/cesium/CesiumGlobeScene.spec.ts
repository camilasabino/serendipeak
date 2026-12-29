import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const cesium = vi.hoisted(() => ({
	viewer: undefined as unknown as FakeViewer,
	releaseLayerListener: vi.fn(),
	releaseFlight: vi.fn(),
	releaseAtlas: vi.fn(),
	releasePicker: vi.fn(),
	releaseLook: vi.fn(),
	renderRequestViewers: [] as unknown[],
	releaseRenderRequests: vi.fn(),
	lookStates: [] as boolean[],
	pickerListeners: [] as unknown[],
	placeAt: vi.fn<() => { latitude: number; longitude: number } | undefined>(),
	atlasSets: [] as unknown[],
	unitCalls: [] as string[],
	summitCalls: [] as string[],
	summitVisibility: [] as boolean[],
	groundScaleUnits: [] as unknown[],
	scaleTrackers: [] as { sample(): unknown; refreshes: number; released: boolean }[],
	flightCallbacks: [] as { kind: 'glide' | 'fly' | 'view'; complete(): void }[],
	flightCancels: 0,
	placedLooks: [] as unknown[],
	holdInputs: vi.fn(),
	orbits: [] as { periodSeconds: number; running: boolean }[],
	summitOrbits: [] as { summit: unknown; periodSeconds: number; running: boolean }[],
	summitOrbitAllowed: (() => false) as () => boolean,
	adopts: 0,
	ranges: [] as number[],
	rangeResult: true,
	zooms: [] as { direction: string; durationSeconds: number }[],
	destroyLayer: vi.fn(),
	viewerError: undefined as Error | undefined,
	viewerOptions: [] as unknown[],
	Ion: { defaultAccessToken: '' },
	// The camera never moves here: view changes have tests of their own.
	Cartesian3: { clone: (value: unknown) => value, equalsEpsilon: () => true },
	ScreenSpaceEventType: { LEFT_CLICK: 0, LEFT_DOUBLE_CLICK: 1 },
	CameraEventType: { WHEEL: 3 },
	KeyboardEventModifier: { CTRL: 1 },
	createWorldTerrainAsync: async () => ({}),
	ImageryLayer: {
		fromWorldImagery: () => ({
			isDestroyed: () => false,
			destroy: () => cesium.destroyLayer(),
			errorEvent: { addEventListener: () => cesium.releaseLayerListener },
			readyEvent: { addEventListener: () => cesium.releaseLayerListener }
		})
	},
	IonImageryProvider: { fromAssetId: () => ({}) },
	buildModuleUrl: (path: string) => `/cesium/${path}`,
	SkyBox: function SkyBox(this: { sources: unknown }, options: { sources: unknown }) {
		this.sources = options.sources;
	},
	Viewer: function Viewer(_container: unknown, options: unknown) {
		cesium.viewerOptions.push(options);
		if (cesium.viewerError) {
			throw cesium.viewerError;
		}
		return cesium.viewer;
	}
}));

vi.mock('cesium', () => cesium);
vi.mock('./ViewSampler', () => ({
	ViewSampler: class {
		viewHeading() {
			return Number.NaN;
		}
		viewport() {
			return { width: 800, height: 600 };
		}
		placeAt() {
			return cesium.placeAt();
		}
		groundScale(system?: unknown) {
			cesium.groundScaleUnits.push(system);
			return undefined;
		}
	}
}));
vi.mock('../scaleTracker', () => ({
	ScaleTracker: class {
		refreshes = 0;
		released = false;
		constructor(readonly options: { sample(): unknown }) {
			cesium.scaleTrackers.push(this);
		}
		sample() {
			return this.options.sample();
		}
		refresh() {
			this.refreshes += 1;
		}
		release() {
			this.released = true;
		}
	}
}));
// A flight that runs until a test completes it, so a test decides when the camera is moving.
vi.mock('./ViewerCameraFlight', () => ({
	ViewerCameraFlight: class {
		release() {
			cesium.releaseFlight();
		}
		glide(_glide: unknown, { onComplete }: { onComplete(): void }) {
			cesium.flightCallbacks.push({ kind: 'glide', complete: onComplete });
		}
		fly(_move: unknown, { onComplete }: { onComplete(): void }) {
			cesium.flightCallbacks.push({ kind: 'fly', complete: onComplete });
		}
		flyToLook(_look: unknown, _durationSeconds: number, { onComplete }: { onComplete(): void }) {
			cesium.flightCallbacks.push({ kind: 'view', complete: onComplete });
			return true;
		}
		applyLook(look: unknown) {
			cesium.placedLooks.push(look);
			return true;
		}
		jump() {}
		cancel() {
			cesium.flightCancels += 1;
		}
		setRange(rangeMeters: number) {
			cesium.ranges.push(rangeMeters);
			return cesium.rangeResult;
		}
		look() {
			return undefined;
		}
		holdInputs() {
			cesium.holdInputs();
		}
		zoom(direction: string, durationSeconds: number) {
			cesium.zooms.push({ direction, durationSeconds });
			return 'zoomed';
		}
		cameraReading() {
			return { headingDegrees: 10, pitchDegrees: -20, rangeMeters: 5000, displayRangeMeters: 5000 };
		}
	}
}));
vi.mock('./SummitMarkers', () => ({
	SummitMarkers: class {
		hide() {
			cesium.summitCalls.push('hide');
		}
		show() {
			cesium.summitCalls.push('show');
		}
		setUnitSystem(system: string) {
			cesium.unitCalls.push(`summit:${system}`);
		}
		setVisible(visible: boolean) {
			cesium.summitVisibility.push(visible);
		}
	}
}));
vi.mock('./AtlasMarkers', () => ({
	AtlasMarkers: class {
		set(markers: unknown) {
			cesium.atlasSets.push(markers);
		}
		setUnitSystem(system: string) {
			cesium.unitCalls.push(`atlas:${system}`);
		}
		read() {
			return { shown: cesium.atlasSets.at(-1) !== undefined };
		}
		release() {
			cesium.releaseAtlas();
		}
	}
}));
vi.mock('./AtlasLook', () => ({
	AtlasLook: class {
		setActive(active: boolean) {
			cesium.lookStates.push(active);
		}
		read() {
			return { intensity: 0 };
		}
		release() {
			cesium.releaseLook();
		}
	}
}));
vi.mock('./AtlasPicker', () => ({
	AtlasPicker: class {
		subscribe(listener: unknown) {
			cesium.pickerListeners.push(listener);
			return () => {
				cesium.pickerListeners.splice(cesium.pickerListeners.indexOf(listener), 1);
			};
		}
		refreshed() {}
		release() {
			cesium.releasePicker();
			cesium.pickerListeners.length = 0;
		}
	}
}));
vi.mock('./ViewerOrbit', () => ({
	ViewerOrbit: class {
		start(periodSeconds: number) {
			this.stop();
			cesium.orbits.push({ periodSeconds, running: true });
			return true;
		}
		stop() {
			for (const orbit of cesium.orbits) {
				orbit.running = false;
			}
		}
		adopt() {
			cesium.adopts += 1;
		}
		get running() {
			return cesium.orbits.some((orbit) => orbit.running);
		}
	}
}));
vi.mock('./ViewerSummitOrbit', () => ({
	ViewerSummitOrbit: class {
		constructor(_cesium: unknown, _viewer: unknown, allowed: () => boolean) {
			cesium.summitOrbitAllowed = allowed;
		}
		start(summit: unknown, periodSeconds: number) {
			this.stop();
			cesium.summitOrbits.push({ summit, periodSeconds, running: true });
			return true;
		}
		stop() {
			for (const orbit of cesium.summitOrbits) {
				orbit.running = false;
			}
		}
	}
}));
vi.mock('./cesiumTerrain', () => ({ createCesiumTerrainSource: () => ({}) }));
vi.mock('./ViewerRenderRequests', () => ({
	ViewerRenderRequests: class {
		constructor(viewer: unknown) {
			cesium.renderRequestViewers.push(viewer);
		}
		release() {
			cesium.releaseRenderRequests();
		}
	}
}));

import { CesiumGlobeScene } from './CesiumGlobeScene';

interface FakeViewer {
	camera: { positionCartographic: { height: number } };
	resize(): void;
	scene: {
		imageryLayers: { remove(): void };
		screenSpaceCameraController: { zoomEventTypes: unknown };
		preUpdate: { addEventListener(listener: () => void): () => void };
		postRender: { addEventListener(listener: () => void): () => void };
		globe: {
			tilesLoaded: boolean;
			tileLoadProgressEvent: { addEventListener(): () => void };
		};
		requestRender: ReturnType<typeof vi.fn>;
		renderError: {
			addEventListener(listener: (scene: unknown, error: unknown) => void): () => void;
		};
		canvas: EventTarget;
	};
	/** Cesium raising its renderError event, as its render loop does when a frame throws. */
	raiseRenderError(error: unknown): void;
	/** Cesium drawing a frame. */
	drawFrame(): void;
	screenSpaceEventHandler: { removeInputAction(type: number): void };
	/** Cesium's credit container; the attributes the scene set on it. */
	bottomContainer: {
		attributes: Map<string, string>;
		setAttribute(name: string, value: string): void;
	};
	isDestroyed(): boolean;
	destroy: ReturnType<typeof vi.fn>;
}

interface AntialiasingProbe {
	msaaSamples: number;
	postProcessStages: { fxaa: { enabled: boolean } };
	canvas: EventTarget;
}

class FakeLinkElement {
	readonly sheet = {};
}

// The scene also watches the display's density, which these tests leave at 1 and never change.
function stubWindow(reducedMotionQuery: () => unknown): void {
	const idleQuery = { addEventListener() {}, removeEventListener() {} };
	vi.stubGlobal('window', {
		devicePixelRatio: 1,
		addEventListener() {},
		removeEventListener() {},
		matchMedia: (query: string) =>
			query.startsWith('(resolution') ? idleQuery : reducedMotionQuery()
	});
}

function fakeViewer(
	removeInputAction: (type: number) => void = () => {},
	removeFrameListener: () => void = () => {},
	destroyViewer: () => void = () => {}
): FakeViewer {
	let destroyed = false;
	const renderErrorListeners = new Set<(scene: unknown, error: unknown) => void>();
	const postRenderListeners = new Set<() => void>();
	return {
		camera: { positionCartographic: { height: 5000 } },
		resize: () => {},
		scene: {
			imageryLayers: { remove: () => {} },
			screenSpaceCameraController: { zoomEventTypes: [3] },
			preUpdate: { addEventListener: () => removeFrameListener },
			postRender: {
				addEventListener: (listener) => {
					postRenderListeners.add(listener);
					return () => postRenderListeners.delete(listener);
				}
			},
			globe: {
				tilesLoaded: false,
				tileLoadProgressEvent: { addEventListener: () => () => {} }
			},
			requestRender: vi.fn(),
			renderError: {
				addEventListener: (listener) => {
					renderErrorListeners.add(listener);
					return () => renderErrorListeners.delete(listener);
				}
			},
			canvas: new EventTarget()
		},
		raiseRenderError: (error) => {
			for (const listener of [...renderErrorListeners]) {
				listener({}, error);
			}
		},
		drawFrame: () => {
			for (const listener of [...postRenderListeners]) {
				listener();
			}
		},
		screenSpaceEventHandler: { removeInputAction },
		bottomContainer: {
			attributes: new Map(),
			setAttribute(name, value) {
				this.attributes.set(name, value);
			}
		},
		isDestroyed: () => destroyed,
		destroy: vi.fn(() => {
			destroyed = true;
			destroyViewer();
		})
	};
}

/** Outside any stage, so there is nothing for the sign to give way to. */
const CONTAINER = { closest: () => null } as unknown as HTMLElement;

const sizedContainer = () =>
	({ closest: () => null, clientWidth: 1280, clientHeight: 800 }) as unknown as HTMLElement;

function create(
	exposeCameraReading?: () => () => void,
	container: HTMLElement = CONTAINER
): Promise<CesiumGlobeScene> {
	return CesiumGlobeScene.create(
		container,
		{ ionToken: 'token', imageryMode: 'world', exposeCameraReading },
		new AbortController().signal
	);
}

describe('CesiumGlobeScene.create after the viewer exists', () => {
	beforeEach(() => {
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.releaseLayerListener.mockReset();
		cesium.releaseFlight.mockReset();
		cesium.destroyLayer.mockReset();
		cesium.viewerError = undefined;
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it("builds the viewer with the sky box from its own faces, not Cesium's default", async () => {
		cesium.viewerOptions.length = 0;
		cesium.viewer = fakeViewer(() => {});
		await create();

		expect(cesium.viewerOptions[0]).toMatchObject({
			skyBox: { sources: { positiveX: '/cesium/Assets/Textures/SkyBox/tycho2t3_80_px.webp' } }
		});
	});

	it('asks for the frames its changes need of the viewer it built', async () => {
		cesium.renderRequestViewers.length = 0;
		cesium.viewer = fakeViewer();
		await create();

		expect(cesium.renderRequestViewers).toEqual([cesium.viewer]);
	});

	it('destroys the viewer and rethrows when entity picking setup fails', async () => {
		const failure = new Error('removeInputAction failed');
		cesium.viewer = fakeViewer(() => {
			throw failure;
		});

		await expect(create()).rejects.toBe(failure);
		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(cesium.releaseLayerListener).toHaveBeenCalledTimes(2);
	});

	it('destroys the built scene and rethrows when exposing the camera reading fails', async () => {
		const failure = new Error('expose failed');
		cesium.viewer = fakeViewer();

		await expect(
			create(() => {
				throw failure;
			})
		).rejects.toBe(failure);
		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(cesium.releaseLayerListener).toHaveBeenCalledTimes(2);
	});

	it('still destroys the viewer and rejects with the original error when imagery release throws', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('removeInputAction failed');
		cesium.viewer = fakeViewer(() => {
			throw failure;
		});
		cesium.releaseLayerListener.mockImplementation(() => {
			throw new Error('imagery release failed');
		});

		await expect(create()).rejects.toBe(failure);

		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(cesium.viewer.isDestroyed()).toBe(true);
		expect(logged).toHaveBeenCalled();
	});

	it('runs every cleanup and keeps the original error when several of them throw', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const failure = new Error('removeInputAction failed');
		cesium.viewer = fakeViewer(
			() => {
				throw failure;
			},
			() => {},
			() => {
				throw new Error('viewer destroy failed');
			}
		);
		cesium.releaseLayerListener.mockImplementation(() => {
			throw new Error('layer listener release failed');
		});

		await expect(create()).rejects.toBe(failure);

		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		const reported = logged.mock.calls.map(([, cause]) => (cause as Error).message);
		expect(reported).toEqual(
			expect.arrayContaining(['layer listener release failed', 'viewer destroy failed'])
		);
	});

	it('does not clean up twice when the built scene owns the failure', async () => {
		const failure = new Error('expose failed');
		cesium.viewer = fakeViewer();

		await expect(
			create(() => {
				throw failure;
			})
		).rejects.toBe(failure);

		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(cesium.releaseFlight).toHaveBeenCalledOnce();
	});

	describe('when the viewer constructor fails', () => {
		function container() {
			const removed: string[] = [];
			const element = {
				querySelector: (selector: string) => ({ remove: () => removed.push(selector) })
			};
			return { element: element as unknown as HTMLElement, removed };
		}

		it('releases everything and rejects with the constructor error', async () => {
			cesium.viewerError = new Error('WebGL unavailable');
			const { element, removed } = container();

			await expect(create(undefined, element)).rejects.toBe(cesium.viewerError);

			expect(cesium.releaseLayerListener).toHaveBeenCalledTimes(2);
			expect(cesium.destroyLayer).toHaveBeenCalledOnce();
			expect(removed).toEqual([':scope > .cesium-viewer', ':scope > .cesium-widget']);
		});

		it('keeps cleaning up and keeps the constructor error when a cleanup throws', async () => {
			const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
			cesium.viewerError = new Error('WebGL unavailable');
			cesium.releaseLayerListener.mockImplementation(() => {
				throw new Error('imagery release failed');
			});
			cesium.destroyLayer.mockImplementation(() => {
				throw new Error('layer destroy failed');
			});
			const { element, removed } = container();

			await expect(create(undefined, element)).rejects.toBe(cesium.viewerError);

			expect(removed).toEqual([':scope > .cesium-viewer', ':scope > .cesium-widget']);
			const reported = logged.mock.calls.map(([, cause]) => (cause as Error).message);
			expect(reported).toEqual(
				expect.arrayContaining(['imagery release failed', 'layer destroy failed'])
			);
		});
	});

	it('lets a trackpad pinch zoom alongside the default zoom bindings', async () => {
		cesium.viewer = fakeViewer();

		await create();

		expect(cesium.viewer.scene.screenSpaceCameraController.zoomEventTypes).toEqual([
			3,
			{ eventType: 3, modifier: 1 }
		]);
	});

	it('swaps MSAA for FXAA when the context reports an Adreno 830', async () => {
		cesium.viewer = fakeViewer();
		const scene = cesium.viewer.scene as unknown as AntialiasingProbe;
		scene.msaaSamples = 4;
		scene.postProcessStages = { fxaa: { enabled: false } };
		scene.canvas = Object.assign(new EventTarget(), {
			getContext: () => ({
				getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
				getParameter: () => 'ANGLE (Qualcomm, Adreno (TM) 830, OpenGL ES 3.2)'
			})
		});

		await create();

		expect(scene.msaaSamples).toBe(1);
		expect(scene.postProcessStages.fxaa.enabled).toBe(true);
	});

	it('leaves MSAA and FXAA alone on any other renderer', async () => {
		cesium.viewer = fakeViewer();
		const scene = cesium.viewer.scene as unknown as AntialiasingProbe;
		scene.msaaSamples = 4;
		scene.postProcessStages = { fxaa: { enabled: false } };
		scene.canvas = Object.assign(new EventTarget(), {
			getContext: () => ({
				getExtension: () => ({ UNMASKED_RENDERER_WEBGL: 1 }),
				getParameter: () => 'ANGLE (Apple, ANGLE Metal Renderer: Apple M5, Unspecified Version)'
			})
		});

		await create();

		expect(scene.msaaSamples).toBe(4);
		expect(scene.postProcessStages.fxaa.enabled).toBe(false);
	});

	it('keeps the viewer alive when initialization succeeds', async () => {
		cesium.viewer = fakeViewer();

		const scene = await create();

		expect(cesium.viewer.destroy).not.toHaveBeenCalled();
		expect(cesium.releaseLayerListener).not.toHaveBeenCalled();
		scene.destroy();
		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
	});
});

describe('CesiumGlobeScene.destroy', () => {
	beforeEach(() => {
		vi.stubGlobal('requestAnimationFrame', () => 1);
		vi.stubGlobal('cancelAnimationFrame', () => {});
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.releaseLayerListener.mockReset();
		cesium.releaseFlight.mockReset();
		cesium.releaseRenderRequests.mockReset();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('releases the camera reading before the flight and the viewer, in that order', async () => {
		const order: string[] = [];
		cesium.viewer = fakeViewer(
			() => {},
			() => order.push('orientation'),
			() => order.push('viewer')
		);
		cesium.releaseFlight.mockImplementation(() => order.push('flight'));
		const scene = await create(() => () => order.push('reading'));
		scene.subscribeOrientation(() => {});

		scene.destroy();

		expect(order).toEqual(['reading', 'orientation', 'flight', 'viewer']);
	});

	it('releases the atlas picker, markers and reading before the viewer', async () => {
		const order: string[] = [];
		cesium.viewer = fakeViewer(
			() => {},
			() => {},
			() => order.push('viewer')
		);
		cesium.releaseAtlas.mockImplementation(() => order.push('atlas markers'));
		cesium.releasePicker.mockImplementation(() => order.push('atlas picker'));
		const scene = await CesiumGlobeScene.create(
			CONTAINER,
			{
				ionToken: 'token',
				imageryMode: 'world',
				exposeAtlasLayer: () => () => order.push('atlas reading')
			},
			new AbortController().signal
		);

		scene.destroy();
		scene.destroy();

		expect(order).toEqual(['atlas reading', 'atlas picker', 'atlas markers', 'viewer']);
	});

	it('stops asking for frames before the markers and the viewer are taken down', async () => {
		const order: string[] = [];
		cesium.viewer = fakeViewer(
			() => {},
			() => {},
			() => order.push('viewer')
		);
		cesium.releaseRenderRequests.mockImplementation(() => order.push('render requests'));
		cesium.releaseAtlas.mockImplementation(() => order.push('atlas markers'));
		const scene = await create();

		scene.destroy();
		scene.destroy();

		expect(order).toEqual(['render requests', 'atlas markers', 'viewer']);
	});

	it('still destroys the viewer when the first disposer throws', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		cesium.viewer = fakeViewer();
		const scene = await create(() => () => {
			throw new Error('reading release failed');
		});

		expect(() => scene.destroy()).not.toThrow();

		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(cesium.releaseFlight).toHaveBeenCalledOnce();
		expect(cesium.releaseLayerListener).toHaveBeenCalledTimes(2);
		expect(error).toHaveBeenCalledOnce();
	});

	it('keeps releasing after the imagery listeners throw', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		const orientationReleased = vi.fn();
		cesium.viewer = fakeViewer(() => {}, orientationReleased);
		cesium.releaseLayerListener.mockImplementation(() => {
			throw new Error('imagery release failed');
		});
		const scene = await create();
		scene.subscribeOrientation(() => {});

		scene.destroy();

		expect(orientationReleased).toHaveBeenCalledOnce();
		expect(cesium.releaseFlight).toHaveBeenCalledOnce();
		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(error).toHaveBeenCalled();
	});

	it('keeps releasing after the orientation tracker throws', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		cesium.viewer = fakeViewer(
			() => {},
			() => {
				throw new Error('frame listener removal failed');
			}
		);
		const scene = await create();
		scene.subscribeOrientation(() => {});

		scene.destroy();

		expect(cesium.releaseFlight).toHaveBeenCalledOnce();
		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(error).toHaveBeenCalledOnce();
	});

	it('destroys the viewer when the camera flight release throws', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		cesium.viewer = fakeViewer();
		cesium.releaseFlight.mockImplementation(() => {
			throw new Error('flight release failed');
		});
		const scene = await create();

		scene.destroy();

		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
		expect(error).toHaveBeenCalledOnce();
	});

	it('reports every failing disposer and does not rethrow', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => {});
		cesium.viewer = fakeViewer(
			() => {},
			() => {
				throw new Error('orientation');
			},
			() => {
				throw new Error('viewer');
			}
		);
		cesium.releaseFlight.mockImplementation(() => {
			throw new Error('flight');
		});
		const scene = await create(() => () => {
			throw new Error('reading');
		});
		scene.subscribeOrientation(() => {});

		expect(() => scene.destroy()).not.toThrow();

		const reported = error.mock.calls.map(([, cause]) => (cause as Error).message);
		expect(reported).toEqual(['reading', 'orientation', 'flight', 'viewer']);
	});

	it('runs each disposer once when destroyed again after a failure', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		cesium.viewer = fakeViewer();
		cesium.releaseFlight.mockImplementation(() => {
			throw new Error('flight release failed');
		});
		const scene = await create();

		scene.destroy();
		scene.destroy();

		expect(cesium.releaseFlight).toHaveBeenCalledOnce();
		expect(cesium.viewer.destroy).toHaveBeenCalledOnce();
	});
});

describe('CesiumGlobeScene view readiness', () => {
	beforeEach(() => {
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	// The scene draws on demand, so a ready view that nothing moves would otherwise never be drawn.
	it('asks a still scene for a frame and settles on it when the view is already ready', async () => {
		cesium.viewer = fakeViewer();
		const scene = await create();
		cesium.viewer.scene.globe.tilesLoaded = true;
		let settled = false;

		const ready = scene.whenViewReady().then(() => {
			settled = true;
		});
		await Promise.resolve();

		expect(cesium.viewer.scene.requestRender).toHaveBeenCalledOnce();
		expect(settled).toBe(false);

		cesium.viewer.drawFrame();
		await ready;
		expect(settled).toBe(true);
	});

	it('waits through frames drawn while the tiles are still loading', async () => {
		cesium.viewer = fakeViewer();
		const scene = await create();
		let settled = false;
		const ready = scene.whenViewReady().then(() => {
			settled = true;
		});

		cesium.viewer.drawFrame();
		await Promise.resolve();
		expect(settled).toBe(false);

		cesium.viewer.scene.globe.tilesLoaded = true;
		cesium.viewer.drawFrame();
		await ready;
		expect(settled).toBe(true);
	});

	it('shows a view whose ground is drawn once finer tiles have had their time, never bare space', async () => {
		vi.useFakeTimers();
		try {
			cesium.viewer = fakeViewer();
			const scene = await create();
			cesium.placeAt.mockReset();
			let settled = false;
			const ready = scene.whenViewReady().then(() => {
				settled = true;
			});

			cesium.viewer.drawFrame();
			expect(cesium.placeAt).not.toHaveBeenCalled();
			await vi.advanceTimersByTimeAsync(4_000);
			expect(cesium.viewer.scene.requestRender).toHaveBeenCalledTimes(2);
			cesium.viewer.drawFrame();
			await vi.advanceTimersByTimeAsync(0);
			expect(settled).toBe(false);

			cesium.placeAt.mockReturnValue({ latitude: 0, longitude: 0 });
			cesium.viewer.drawFrame();
			await ready;
			expect(settled).toBe(true);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe('CesiumGlobeScene camera reads and zoom steps', () => {
	const TARGET = {
		slug: 'aconcagua',
		name: 'Aconcagua',
		latitude: -32.65,
		longitude: -70.01,
		elevationMeters: 6961,
		camera: {
			headingDegrees: 66.87,
			pitchDegrees: -18,
			rangeMeters: 4321,
			framing: { x: 0.1, y: -0.2 }
		}
	};

	beforeEach(() => {
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.flightCallbacks.length = 0;
		cesium.holdInputs.mockReset();
		cesium.zooms.length = 0;
		cesium.viewer = fakeViewer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	async function sceneWithMountain(): Promise<CesiumGlobeScene> {
		const scene = await create(undefined, sizedContainer());
		const arrival = scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));
		cesium.flightCallbacks.shift()!.complete();
		await arrival;

		return scene;
	}

	it('gives no pose while the reveal is still flying', async () => {
		const scene = await create(undefined, sizedContainer());
		const arrival = scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));

		expect(scene.readCamera()).toBeUndefined();

		cesium.flightCallbacks.shift()!.complete();
		await arrival;
		expect(scene.readCamera()).toBeDefined();
	});

	it('gives the pose once the mountain has been reached', async () => {
		const scene = await sceneWithMountain();

		expect(scene.readCamera()).toMatchObject({ headingDegrees: 10, rangeMeters: 5000 });
	});

	it('gives no pose while a restore is flying, and gives it again when the flight ends', async () => {
		const scene = await sceneWithMountain();

		expect(scene.resetView()).toBe('reset');
		expect(cesium.flightCallbacks).toEqual([expect.objectContaining({ kind: 'fly' })]);
		expect(scene.readCamera()).toBeUndefined();

		cesium.flightCallbacks.shift()!.complete();
		expect(scene.readCamera()).toBeDefined();
	});

	it('holds direct input while a restore flies', async () => {
		const scene = await sceneWithMountain();

		expect(scene.resetView()).toBe('reset');

		expect(cesium.flightCallbacks).toEqual([expect.objectContaining({ kind: 'fly' })]);
		expect(cesium.holdInputs).toHaveBeenCalledOnce();
	});

	it('leaves direct input free after an instant restore under reduced motion', async () => {
		const motion = { matches: false };
		stubWindow(() => motion);
		const scene = await sceneWithMountain();
		motion.matches = true;

		expect(scene.resetView()).toBe('reset');

		expect(cesium.flightCallbacks).toEqual([]);
		expect(cesium.holdInputs).not.toHaveBeenCalled();
	});

	it('refuses a zoom step while the reveal or a restore owns the camera', async () => {
		const scene = await create(undefined, sizedContainer());
		const arrival = scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));

		expect(scene.zoomView('in')).toBe('unavailable');

		cesium.flightCallbacks.shift()!.complete();
		await arrival;
		expect(scene.resetView()).toBe('reset');
		expect(scene.zoomView('out')).toBe('unavailable');

		cesium.flightCallbacks.shift()!.complete();
		expect(scene.zoomView('out')).toBe('zoomed');
		expect(cesium.zooms).toEqual([{ direction: 'out', durationSeconds: 0.5 }]);
	});

	it('steps instantly under reduced motion', async () => {
		stubWindow(() => ({ matches: true }));
		const scene = await create();

		expect(scene.zoomView('in')).toBe('zoomed');
		expect(cesium.zooms).toEqual([{ direction: 'in', durationSeconds: 0 }]);
	});

	it('refuses a zoom step once the scene is destroyed', async () => {
		const scene = await sceneWithMountain();

		scene.destroy();

		expect(scene.zoomView('in')).toBe('unavailable');
		expect(cesium.zooms).toEqual([]);
	});

	it('gives no pose once the scene is destroyed', async () => {
		const scene = await sceneWithMountain();

		scene.destroy();

		expect(scene.readCamera()).toBeUndefined();
	});
});

describe('CesiumGlobeScene ambient orbit', () => {
	beforeEach(() => {
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.flightCallbacks.length = 0;
		cesium.orbits.length = 0;
		cesium.adopts = 0;
		cesium.ranges.length = 0;
		cesium.rangeResult = true;
		cesium.viewer = fakeViewer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const TARGET = { slug: 'peak', name: 'Peak', latitude: 1, longitude: 2, elevationMeters: 3000 };

	it('starts only while no choreography owns the camera, and every flight stops it', async () => {
		const scene = await create(undefined, sizedContainer());
		expect(scene.startOrbit(300, () => {})).toBe(true);

		void scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));

		expect(cesium.orbits.every((orbit) => !orbit.running)).toBe(true);
		expect(scene.startOrbit(300, () => {})).toBe(false);
	});

	it('refits the range of a free camera and lets the orbit carry on from there', async () => {
		const scene = await create();
		scene.startOrbit(300, () => {});

		expect(scene.refitRange(12_000_000)).toBe('refitted');

		expect(cesium.ranges).toEqual([12_000_000]);
		expect(cesium.adopts).toBe(1);
		expect(cesium.orbits.filter((orbit) => orbit.running)).toHaveLength(1);
	});

	it('leaves the range alone while a flight owns the camera', async () => {
		const scene = await create();
		void scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));

		expect(scene.refitRange(12_000_000)).toBe('busy');

		expect(cesium.ranges).toEqual([]);
		expect(cesium.adopts).toBe(0);
	});

	it('reports a camera that cannot be placed without adopting the move', async () => {
		const scene = await create();
		cesium.rangeResult = false;

		expect(scene.refitRange(12_000_000)).toBe('unavailable');

		expect(cesium.adopts).toBe(0);
	});

	it('refits nothing once destroyed', async () => {
		const scene = await create();
		scene.destroy();

		expect(scene.refitRange(12_000_000)).toBe('unavailable');

		expect(cesium.ranges).toEqual([]);
	});

	it('cannot turn under reduced motion', async () => {
		stubWindow(() => ({ matches: true }));
		const scene = await create();

		expect(scene.canOrbit()).toBe(false);
	});

	it('hands atlas markers to their layer, and nothing once destroyed', async () => {
		cesium.atlasSets.length = 0;
		const scene = await create();
		const markers = [
			{ slug: 'a', name: 'A', latitude: 1, longitude: 2, elevationMeters: 3 }
		] as const;

		scene.setAtlasMarkers(markers);
		scene.setAtlasMarkers(undefined);
		scene.destroy();
		scene.setAtlasMarkers(markers);

		expect(cesium.atlasSets).toEqual([markers, undefined]);
	});

	it('hands the atlas presentation to its look, and nothing once destroyed', async () => {
		cesium.lookStates.length = 0;
		const scene = await create();

		scene.setAtlasPresentation(true);
		scene.setAtlasPresentation(false);
		scene.destroy();
		scene.setAtlasPresentation(true);

		expect(cesium.lookStates).toEqual([true, false]);
	});

	it('releases the atlas look and its reading before the viewer, once', async () => {
		const order: string[] = [];
		cesium.viewer = fakeViewer(
			() => {},
			() => {},
			() => order.push('viewer')
		);
		cesium.releaseLook.mockImplementation(() => order.push('atlas look'));
		const scene = await CesiumGlobeScene.create(
			CONTAINER,
			{
				ionToken: 'token',
				imageryMode: 'world',
				exposeAtlasLook: () => () => order.push('look reading')
			},
			new AbortController().signal
		);

		scene.destroy();
		scene.destroy();

		expect(order).toEqual(['look reading', 'atlas look', 'viewer']);
	});

	it('hands marker activation to the picker, one listener at a time, and none once destroyed', async () => {
		cesium.pickerListeners.length = 0;
		const scene = await create();
		const first = vi.fn();
		const second = vi.fn();

		const releaseFirst = scene.subscribeMarkerActivation(first);
		releaseFirst();
		scene.subscribeMarkerActivation(second);
		expect(cesium.pickerListeners).toEqual([second]);

		scene.destroy();
		expect(cesium.pickerListeners).toEqual([]);
		scene.subscribeMarkerActivation(first);
		expect(cesium.pickerListeners).toEqual([]);
	});

	it('hears presses and wheels on the globe until released or destroyed', async () => {
		const scene = await create();
		const heard = vi.fn();
		const release = scene.subscribeInteraction(heard);
		const canvas = cesium.viewer.scene.canvas;

		canvas.dispatchEvent(new Event('pointerdown'));
		canvas.dispatchEvent(new Event('wheel'));
		expect(heard).toHaveBeenCalledTimes(2);

		release();
		canvas.dispatchEvent(new Event('pointerdown'));
		expect(heard).toHaveBeenCalledTimes(2);

		scene.subscribeInteraction(heard);
		scene.startOrbit(300, () => {});
		scene.destroy();
		canvas.dispatchEvent(new Event('wheel'));
		expect(heard).toHaveBeenCalledTimes(2);
		expect(cesium.orbits.every((orbit) => !orbit.running)).toBe(true);
		expect(scene.canOrbit()).toBe(false);
	});
});

describe('CesiumGlobeScene mountain orbit', () => {
	const TARGET = {
		slug: 'aconcagua',
		name: 'Aconcagua',
		latitude: -32.65,
		longitude: -70.01,
		elevationMeters: 6961
	};
	const OTHER = { ...TARGET, slug: 'fitz-roy', name: 'Fitz Roy', latitude: -49.27 };
	const LOOK = {
		latitude: 0,
		longitude: 0,
		altitudeMeters: 0,
		headingDegrees: 0,
		pitchDegrees: -90,
		rangeMeters: 12_000_000,
		framingX: 0,
		framingY: 0
	};
	let motion: { matches: boolean };

	beforeEach(() => {
		motion = { matches: false };
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => motion);
		cesium.flightCallbacks.length = 0;
		cesium.orbits.length = 0;
		cesium.summitOrbits.length = 0;
		cesium.viewer = fakeViewer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	const running = () => cesium.summitOrbits.filter((orbit) => orbit.running);

	async function sceneWithMountain(): Promise<CesiumGlobeScene> {
		const scene = await create(undefined, sizedContainer());
		const arrival = scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));
		cesium.flightCallbacks.shift()!.complete();
		await arrival;

		return scene;
	}

	it('refuses before a mountain has been arrived at, and while its reveal flies', async () => {
		const scene = await create(undefined, sizedContainer());
		expect(scene.startMountainOrbit(60, () => {})).toBe(false);

		void scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(1));

		expect(scene.startMountainOrbit(60, () => {})).toBe(false);
		expect(cesium.summitOrbits).toEqual([]);
	});

	it('circles the summit of the mountain it arrived at, and stops the atlas orbit', async () => {
		const scene = await sceneWithMountain();
		scene.startOrbit(300, () => {});

		expect(scene.startMountainOrbit(60, () => {})).toBe(true);

		expect(running()).toEqual([{ summit: TARGET, periodSeconds: 60, running: true }]);
		expect(cesium.orbits.every((orbit) => !orbit.running)).toBe(true);
	});

	it('reports a restore flight taking the camera and landing, and nothing once destroyed', async () => {
		const scene = await sceneWithMountain();
		const listener = vi.fn();
		const release = scene.subscribeFlight(listener);

		expect(scene.resetView()).toBe('reset');
		expect(listener.mock.calls).toEqual([[true]]);
		cesium.flightCallbacks.shift()!.complete();
		expect(listener.mock.calls).toEqual([[true], [false]]);

		expect(scene.resetView()).toBe('reset');
		scene.destroy();
		expect(listener.mock.calls).toEqual([[true], [false], [true]]);
		release();
	});

	it('keeps only the latest flight subscription, and none after release', async () => {
		const scene = await sceneWithMountain();
		const first = vi.fn();
		const second = vi.fn();
		scene.subscribeFlight(first);
		const release = scene.subscribeFlight(second);
		release();

		expect(scene.resetView()).toBe('reset');

		expect(first).not.toHaveBeenCalled();
		expect(second).not.toHaveBeenCalled();
	});

	it('is stopped by the atlas orbit, so the two never turn the camera together', async () => {
		const scene = await sceneWithMountain();
		scene.startMountainOrbit(60, () => {});

		scene.startOrbit(300, () => {});

		expect(running()).toEqual([]);
	});

	it('stops for Reset, which still restores the pose, and is refused while it flies', async () => {
		const scene = await sceneWithMountain();
		scene.startMountainOrbit(60, () => {});

		expect(scene.resetView()).toBe('reset');

		expect(running()).toEqual([]);
		expect(scene.startMountainOrbit(60, () => {})).toBe(false);
		expect(cesium.summitOrbitAllowed()).toBe(false);

		cesium.flightCallbacks.shift()!.complete();
		expect(cesium.summitOrbitAllowed()).toBe(true);
		expect(scene.startMountainOrbit(60, () => {})).toBe(true);
	});

	it('stops before a zoom step', async () => {
		const scene = await sceneWithMountain();
		scene.startMountainOrbit(60, () => {});

		expect(scene.zoomView('in')).toBe('zoomed');

		expect(running()).toEqual([]);
	});

	it('stops when the next mountain is shown, and refuses until it arrives', async () => {
		const scene = await sceneWithMountain();
		scene.startMountainOrbit(60, () => {});

		const arrival = scene.showMountain(OTHER, 'next');

		expect(running()).toEqual([]);
		expect(scene.startMountainOrbit(60, () => {})).toBe(false);

		// This flight double has no pose to plan from, so the next mountain is placed directly.
		await expect(arrival).resolves.toEqual({ status: 'arrived' });
		expect(scene.startMountainOrbit(60, () => {})).toBe(true);
		expect(running()).toEqual([{ summit: OTHER, periodSeconds: 60, running: true }]);
	});

	it('stops when the mountain is let go or the overview is shown', async () => {
		const scene = await sceneWithMountain();
		scene.startMountainOrbit(60, () => {});

		scene.clearTarget();
		expect(running()).toEqual([]);
		expect(scene.startMountainOrbit(60, () => {})).toBe(false);

		const again = await sceneWithMountain();
		again.startMountainOrbit(60, () => {});
		void again.showOverview(LOOK, true);
		expect(running()).toEqual([]);
	});

	it('is not allowed to turn under reduced motion', async () => {
		await sceneWithMountain();
		expect(cesium.summitOrbitAllowed()).toBe(true);

		motion.matches = true;

		expect(cesium.summitOrbitAllowed()).toBe(false);
	});

	it('stops with the scene and refuses once destroyed', async () => {
		const scene = await sceneWithMountain();
		scene.startMountainOrbit(60, () => {});

		scene.destroy();

		expect(running()).toEqual([]);
		expect(scene.startMountainOrbit(60, () => {})).toBe(false);
		expect(() => scene.stopMountainOrbit()).not.toThrow();
	});
});

describe('CesiumGlobeScene render failures', () => {
	const settle = () => Promise.resolve();

	beforeEach(() => {
		vi.stubGlobal('requestAnimationFrame', () => 1);
		vi.stubGlobal('cancelAnimationFrame', () => {});
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.viewer = fakeViewer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('reports a render loop error after the failing frame has returned', async () => {
		const scene = await create();
		const failed = vi.fn();
		const failure = new Error('Expected width to be greater than 0, actual value was 0');
		scene.subscribeFailure(failed);

		cesium.viewer.raiseRenderError(failure);
		expect(failed).not.toHaveBeenCalled();
		await settle();

		expect(failed).toHaveBeenCalledExactlyOnceWith(failure);
		expect(cesium.viewer.destroy).not.toHaveBeenCalled();
	});

	it('reports only the first of several render errors', async () => {
		const scene = await create();
		const failed = vi.fn();
		scene.subscribeFailure(failed);
		const first = new Error('first');

		cesium.viewer.raiseRenderError(first);
		cesium.viewer.raiseRenderError(new Error('second'));
		await settle();
		cesium.viewer.raiseRenderError(new Error('third'));
		await settle();

		expect(failed).toHaveBeenCalledExactlyOnceWith(first);
	});

	it('reports nothing once released, replaced or destroyed', async () => {
		const scene = await create();
		const released = vi.fn();
		const replaced = vi.fn();
		const current = vi.fn();
		scene.subscribeFailure(released)();
		scene.subscribeFailure(replaced);
		scene.subscribeFailure(current);

		cesium.viewer.raiseRenderError(new Error('boom'));
		await settle();
		expect(released).not.toHaveBeenCalled();
		expect(replaced).not.toHaveBeenCalled();
		expect(current).toHaveBeenCalledOnce();
	});

	it('drops an error that was already on its way when the scene is destroyed', async () => {
		const scene = await create();
		const failed = vi.fn();
		scene.subscribeFailure(failed);

		cesium.viewer.raiseRenderError(new Error('boom'));
		scene.destroy();
		await settle();
		cesium.viewer.raiseRenderError(new Error('late'));
		await settle();

		expect(failed).not.toHaveBeenCalled();
		expect(scene.subscribeFailure(failed)).toBeTypeOf('function');
		cesium.viewer.raiseRenderError(new Error('after'));
		await settle();
		expect(failed).not.toHaveBeenCalled();
	});
});

describe('CesiumGlobeScene overview flights', () => {
	const LOOK = {
		latitude: -35,
		longitude: -68,
		altitudeMeters: 0,
		headingDegrees: 0,
		pitchDegrees: -89,
		rangeMeters: 3_000_000,
		framingX: 0,
		framingY: 0
	};

	beforeEach(() => {
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.flightCallbacks.length = 0;
		cesium.flightCancels = 0;
		cesium.placedLooks.length = 0;
		cesium.holdInputs.mockReset();
		cesium.viewer = fakeViewer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('flies to a look and leaves direct input free, unlike a restore', async () => {
		const scene = await create();

		const arrival = scene.showOverview(LOOK, true);
		expect(cesium.flightCallbacks).toEqual([expect.objectContaining({ kind: 'view' })]);
		expect(cesium.holdInputs).not.toHaveBeenCalled();

		cesium.flightCallbacks.shift()!.complete();
		await expect(arrival).resolves.toEqual({ status: 'arrived' });
	});

	it('gives way to the first press on the globe, which ends the flight as interrupted', async () => {
		const scene = await create();
		const heard = vi.fn();
		scene.subscribeInteraction(heard);
		const arrival = scene.showOverview(LOOK, true);

		cesium.viewer.scene.canvas.dispatchEvent(new Event('pointerdown'));

		await expect(arrival).resolves.toEqual({ status: 'interrupted' });
		expect(cesium.flightCancels).toBe(1);
		expect(heard).toHaveBeenCalledOnce();
	});

	it('gives way to a wheel as well, and cancels a flight only once', async () => {
		const scene = await create();
		scene.subscribeInteraction(() => {});
		const arrival = scene.showOverview(LOOK, true);

		cesium.viewer.scene.canvas.dispatchEvent(new Event('wheel'));
		cesium.viewer.scene.canvas.dispatchEvent(new Event('wheel'));

		await expect(arrival).resolves.toEqual({ status: 'interrupted' });
		expect(cesium.flightCancels).toBe(1);
	});

	it('does not cancel a flight that has arrived when a press comes later', async () => {
		const scene = await create();
		scene.subscribeInteraction(() => {});
		const arrival = scene.showOverview(LOOK, true);
		cesium.flightCallbacks.shift()!.complete();
		await arrival;

		cesium.viewer.scene.canvas.dispatchEvent(new Event('pointerdown'));

		expect(cesium.flightCancels).toBe(0);
	});

	it('does not cancel a flight to a mountain, which the reader cannot interrupt this way', async () => {
		const scene = await create(undefined, sizedContainer());
		scene.subscribeInteraction(() => {});
		void scene.showOverview(LOOK, true);
		void scene.showMountain(
			{ slug: 'peak', name: 'Peak', latitude: 1, longitude: 2, elevationMeters: 3000 },
			'initial'
		);
		await vi.waitFor(() => expect(cesium.flightCallbacks).toHaveLength(2));
		const cancelled = cesium.flightCancels;

		cesium.viewer.scene.canvas.dispatchEvent(new Event('pointerdown'));

		expect(cesium.flightCancels).toBe(cancelled);
	});

	it('supersedes a flight in the air with the next one', async () => {
		const scene = await create();
		const first = scene.showOverview(LOOK, true);

		const second = scene.showOverview({ ...LOOK, longitude: 10 }, true);

		await expect(first).resolves.toEqual({ status: 'interrupted' });
		cesium.flightCallbacks.pop()!.complete();
		await expect(second).resolves.toEqual({ status: 'arrived' });
	});

	it('places the look at once, with no flight, when the reader prefers reduced motion', async () => {
		stubWindow(() => ({ matches: true }));
		const scene = await create();

		const arrival = scene.showOverview(LOOK, true);

		expect(cesium.flightCallbacks).toEqual([]);
		expect(cesium.placedLooks).toEqual([LOOK]);
		await expect(arrival).resolves.toEqual({ status: 'arrived' });
	});
});

describe('CesiumGlobeScene unit system', () => {
	const LOOK = {
		latitude: -35,
		longitude: -68,
		altitudeMeters: 0,
		headingDegrees: 0,
		pitchDegrees: -89,
		rangeMeters: 3_000_000,
		framingX: 0,
		framingY: 0
	};
	const TARGET = { slug: 'peak', name: 'Peak', latitude: 1, longitude: 2, elevationMeters: 3000 };
	const STAGE = sizedContainer();

	beforeEach(() => {
		vi.stubGlobal('HTMLLinkElement', FakeLinkElement);
		vi.stubGlobal('document', { getElementById: () => new FakeLinkElement() });
		stubWindow(() => ({ matches: false }));
		cesium.flightCallbacks.length = 0;
		cesium.flightCancels = 0;
		cesium.placedLooks.length = 0;
		cesium.orbits.length = 0;
		cesium.atlasSets.length = 0;
		cesium.unitCalls.length = 0;
		cesium.summitCalls.length = 0;
		cesium.summitVisibility.length = 0;
		cesium.groundScaleUnits.length = 0;
		cesium.scaleTrackers.length = 0;
		cesium.viewer = fakeViewer();
	});

	afterEach(() => {
		vi.unstubAllGlobals();
		vi.restoreAllMocks();
	});

	it('hands the unit to the summit pill, the atlas preview and the scale bar', async () => {
		const scene = await create();
		scene.subscribeScale(() => {});

		scene.setUnitSystem('imperial');

		expect(cesium.unitCalls).toEqual(['summit:imperial', 'atlas:imperial']);
		expect(cesium.scaleTrackers[0]!.refreshes).toBe(1);
	});

	it('hands the summit marker choice to the summit markers alone, leaving the atlas ones and the camera', async () => {
		const scene = await create();
		const atlas = cesium.atlasSets.length;

		scene.setSummitMarkerVisible(false);
		scene.setSummitMarkerVisible(true);

		expect(cesium.summitVisibility).toEqual([false, true]);
		expect(cesium.atlasSets).toHaveLength(atlas);
		expect(cesium.summitCalls).toEqual([]);
		expect(cesium.flightCallbacks).toHaveLength(0);
	});

	it('ignores a summit marker choice once destroyed', async () => {
		const scene = await create();
		scene.destroy();
		cesium.summitVisibility.length = 0;

		scene.setSummitMarkerVisible(false);

		expect(cesium.summitVisibility).toEqual([]);
	});

	it('words the next scale reading in the unit in force', async () => {
		const scene = await create();
		scene.subscribeScale(() => {});
		const tracker = cesium.scaleTrackers[0]!;

		tracker.sample();
		scene.setUnitSystem('imperial');
		tracker.sample();
		scene.setUnitSystem('metric');
		tracker.sample();

		expect(cesium.groundScaleUnits).toEqual(['metric', 'imperial', 'metric']);
	});

	it('is idempotent and deterministic across repeated toggles', async () => {
		const scene = await create();
		scene.subscribeScale(() => {});

		scene.setUnitSystem('metric');
		expect(cesium.unitCalls).toEqual([]);
		scene.setUnitSystem('imperial');
		scene.setUnitSystem('imperial');
		scene.setUnitSystem('metric');
		scene.setUnitSystem('imperial');

		expect(cesium.unitCalls).toEqual([
			'summit:imperial',
			'atlas:imperial',
			'summit:metric',
			'atlas:metric',
			'summit:imperial',
			'atlas:imperial'
		]);
		expect(cesium.scaleTrackers[0]!.refreshes).toBe(3);
	});

	it('is applied with no scale subscription and to one made afterwards', async () => {
		const scene = await create();

		expect(() => scene.setUnitSystem('imperial')).not.toThrow();
		scene.subscribeScale(() => {});
		cesium.scaleTrackers[0]!.sample();

		expect(cesium.groundScaleUnits).toEqual(['imperial']);
	});

	it('leaves a flight to the overview in the air, flying on to arrive', async () => {
		const scene = await create();
		const arrival = scene.showOverview(LOOK, true);
		expect(cesium.flightCallbacks).toHaveLength(1);

		scene.setUnitSystem('imperial');
		scene.setUnitSystem('metric');

		expect(cesium.flightCallbacks).toHaveLength(1);
		expect(cesium.flightCancels).toBe(0);
		expect(cesium.placedLooks).toEqual([]);
		cesium.flightCallbacks.shift()!.complete();
		await expect(arrival).resolves.toEqual({ status: 'arrived' });
	});

	it('leaves a flight to a mountain alone, and does not present it again', async () => {
		const scene = await create(undefined, STAGE);
		void scene.showMountain(TARGET, 'initial');
		await vi.waitFor(() => expect(cesium.flightCallbacks.length).toBeGreaterThan(0));
		const flights = cesium.flightCallbacks.length;
		const summit = [...cesium.summitCalls];

		scene.setUnitSystem('imperial');

		expect(cesium.flightCallbacks).toHaveLength(flights);
		expect(cesium.flightCancels).toBe(0);
		expect(cesium.summitCalls).toEqual(summit);
	});

	it('does not recreate the viewer, move the camera or touch the atlas markers', async () => {
		const scene = await create();
		scene.setAtlasMarkers([]);
		const sets = cesium.atlasSets.length;

		scene.setUnitSystem('imperial');

		expect(cesium.viewer.destroy).not.toHaveBeenCalled();
		expect(cesium.atlasSets).toHaveLength(sets);
		expect(cesium.flightCallbacks).toEqual([]);
		expect(cesium.placedLooks).toEqual([]);
	});

	it('keeps an ambient orbit turning', async () => {
		const scene = await create(undefined, STAGE);
		expect(scene.startOrbit(300, () => {})).toBe(true);

		scene.setUnitSystem('imperial');

		expect(cesium.orbits.filter((orbit) => orbit.running)).toHaveLength(1);
		expect(cesium.orbits).toHaveLength(1);
	});

	it('does nothing once destroyed, and a late call never reaches the released parts', async () => {
		const scene = await create();
		scene.subscribeScale(() => {});
		scene.destroy();

		expect(() => scene.setUnitSystem('imperial')).not.toThrow();

		expect(cesium.unitCalls).toEqual([]);
		expect(cesium.scaleTrackers[0]!.refreshes).toBe(0);
	});
});
