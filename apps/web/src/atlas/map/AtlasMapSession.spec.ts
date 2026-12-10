import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AtlasMarker } from '../../stage/globe/atlasMarkers';
import { ATLAS_VIEW } from '../../stage/globe/atlasView';
import { frameCamera, overviewCamera, type AtlasCamera } from './atlasMapFraming';
import { AtlasMapMemory, type AtlasFraming } from './atlasMapPolicy';
import type { AtlasMapScene, AtlasSceneEvents, AtlasSceneRequest } from './AtlasMapScene';
import { AtlasMapSession } from './AtlasMapSession';

const SIZE = { width: 860, height: 640 };
const NEPAL = [{ latitude: 27.99, longitude: 86.9 }];
const CHILE = [
	{ latitude: -23.3, longitude: -67.8 },
	{ latitude: -49.27, longitude: -73.04 }
];
const WORLD: AtlasFraming = { scope: 'all', view: ATLAS_VIEW };
const IN_NEPAL: AtlasFraming = { scope: 'NP', view: { ...ATLAS_VIEW, focus: NEPAL } };
const IN_CHILE: AtlasFraming = { scope: 'CL', view: { ...ATLAS_VIEW, focus: CHILE } };
const MARKER: AtlasMarker = {
	slug: 'olympus',
	name: 'Olympus',
	latitude: 40,
	longitude: 22,
	elevationMeters: 2917
};
const READER: AtlasCamera = { latitude: 5, longitude: 6, zoom: 4 };

function fakeScene(request: AtlasSceneRequest) {
	let camera = request.camera;
	let size = SIZE;
	const scene = {
		setMarkers: vi.fn(),
		highlight: vi.fn(),
		setUnitSystem: vi.fn(),
		setLocale: vi.fn(),
		setOneFingerPan: vi.fn(),
		moveCamera: vi.fn((next: AtlasCamera) => {
			camera = next;
		}),
		camera: () => camera,
		size: () => size,
		zoom: vi.fn(),
		destroy: vi.fn()
	} satisfies AtlasMapScene;

	return {
		scene,
		events: request.events as AtlasSceneEvents,
		request,
		/** The reader's own gesture, which the scene reports as it starts. */
		drag(next: AtlasCamera) {
			request.events.onReaderMove();
			camera = next;
		},
		/** A new stage shape: the renderer keeps its camera and reports only that the view changed. */
		resize(next: typeof SIZE) {
			size = next;
			request.events.onViewChange();
		}
	};
}

function open({
	framing = WORLD,
	memory = new AtlasMapMemory(),
	markers = [MARKER]
}: { framing?: AtlasFraming; memory?: AtlasMapMemory; markers?: AtlasMarker[] } = {}) {
	const scenes: ReturnType<typeof fakeScene>[] = [];
	const onStatus = vi.fn();
	const session = new AtlasMapSession({
		container: { clientWidth: SIZE.width, clientHeight: SIZE.height } as HTMLElement,
		createScene: async (request) => {
			const fake = fakeScene(request);
			scenes.push(fake);
			return fake.scene;
		},
		memory,
		framing,
		markers,
		unitSystem: 'metric',
		locale: 'en',
		onStatus,
		onActivate: vi.fn(),
		onViewChange: vi.fn()
	});

	return { session, memory, onStatus, scene: () => scenes[0]! };
}

const created = () => Promise.resolve();

afterEach(() => vi.restoreAllMocks());

describe('AtlasMapSession first visit', () => {
	it('opens on the whole world with the markers', async () => {
		const { scene } = open();
		await created();

		expect(scene().request.camera).toEqual(overviewCamera(SIZE));
		expect(scene().scene.setMarkers).toHaveBeenCalledWith([MARKER]);
	});

	it('opens on what the filters frame', async () => {
		const { scene } = open({ framing: IN_CHILE });
		await created();

		expect(scene().request.camera).toEqual(frameCamera(CHILE, SIZE));
	});
});

describe('AtlasMapSession camera', () => {
	it('flies to a new geographic choice, and not for the same places again', async () => {
		const { session, scene } = open();
		await created();

		session.setFraming(IN_NEPAL);
		expect(scene().scene.moveCamera).toHaveBeenLastCalledWith(frameCamera(NEPAL, SIZE), 'ease');
		session.setFraming({ ...IN_NEPAL });
		session.setMarkers([]);
		session.setUnitSystem('imperial');
		expect(scene().scene.moveCamera).toHaveBeenCalledTimes(1);
	});

	it('leaves a map the reader moved where it is when the choice only narrows', async () => {
		const { session, scene } = open({ framing: IN_CHILE });
		await created();
		scene().drag(READER);

		session.setFraming({ scope: 'CL', view: { ...ATLAS_VIEW, focus: [CHILE[0]!] } });
		expect(scene().scene.moveCamera).not.toHaveBeenCalled();
		session.setFraming(IN_NEPAL);
		expect(scene().scene.moveCamera).toHaveBeenCalledTimes(1);
	});

	it('leaves the camera alone when the stage changes shape, however often', async () => {
		const { scene } = open({ framing: IN_CHILE });
		await created();
		const framed = scene().scene.camera();

		for (let turn = 0; turn < 3; turn += 1) {
			scene().resize({ width: 1200, height: SIZE.height });
			scene().resize(SIZE);
		}

		expect(scene().scene.moveCamera).not.toHaveBeenCalled();
		expect(scene().scene.camera()).toEqual(framed);
	});

	it('frames a new geographic choice, and Reset, for the stage as it is by then', async () => {
		const { session, scene } = open();
		await created();
		const wide = { width: 1200, height: SIZE.height };
		scene().resize(wide);

		session.setFraming(IN_CHILE);
		expect(scene().scene.moveCamera).toHaveBeenLastCalledWith(frameCamera(CHILE, wide), 'ease');
		session.setFraming(WORLD);
		scene().drag(READER);
		session.reset();
		expect(scene().scene.moveCamera).toHaveBeenLastCalledWith(overviewCamera(wide), 'ease');
	});

	it('closes in on a pressed cluster and keeps that view', async () => {
		const { scene } = open();
		await created();
		const pair = [MARKER, { ...MARKER, slug: 'other', latitude: 40.05 }];

		scene().events.onExpand(pair);

		expect(scene().scene.camera().zoom).toBeGreaterThan(overviewCamera(SIZE).zoom);
	});
});

describe('AtlasMapSession memory', () => {
	async function leftAt(framing: AtlasFraming, camera: AtlasCamera | undefined) {
		const first = open({ framing });
		await created();
		if (camera) first.scene().drag(camera);
		first.session.dispose();

		return first.memory;
	}

	it('comes back to where the reader left the map', async () => {
		const memory = await leftAt(IN_CHILE, READER);
		const { scene } = open({ framing: IN_CHILE, memory });
		await created();

		expect(scene().request.camera).toEqual(READER);
	});

	it('frames again when the geographic choice changed while away', async () => {
		const memory = await leftAt(IN_CHILE, READER);
		const { scene } = open({ framing: IN_NEPAL, memory });
		await created();

		expect(scene().request.camera).toEqual(frameCamera(NEPAL, SIZE));
	});

	it('frames an untouched map for the stage it comes back to', async () => {
		const memory = await leftAt(IN_CHILE, undefined);
		const { scene } = open({ framing: IN_CHILE, memory });
		await created();

		expect(scene().request.camera).toEqual(frameCamera(CHILE, SIZE));
	});

	it('keeps nothing from a map that was closed before it existed', () => {
		const { session, memory } = open();
		session.dispose();

		expect(memory.recall()).toBeUndefined();
	});
});

describe('AtlasMapSession lifecycle', () => {
	it('destroys a scene that arrives after it was disposed', async () => {
		const { session, scene } = open();
		session.dispose();
		await created();

		expect(scene().scene.destroy).toHaveBeenCalledTimes(1);
		expect(scene().scene.setMarkers).not.toHaveBeenCalled();
	});

	it('destroys its scene once, and hears nothing from it afterwards', async () => {
		const { session, scene, onStatus } = open();
		await created();

		session.dispose();
		session.dispose();
		scene().events.onReady();

		expect(scene().scene.destroy).toHaveBeenCalledTimes(1);
		expect(onStatus).not.toHaveBeenCalled();
	});

	it('releases a map that fails and says so once', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const { scene, onStatus } = open();
		await created();

		scene().events.onFailure(new Error('style'));
		scene().events.onFailure(new Error('style'));

		expect(onStatus.mock.calls).toEqual([['failed']]);
		expect(scene().scene.destroy).toHaveBeenCalledTimes(1);
	});

	it('hands a scene what was asked before it existed', async () => {
		const { session, scene } = open({ markers: [] });
		session.highlight('olympus');
		session.setMarkers([MARKER]);
		session.setOneFingerPan(true);
		session.setUnitSystem('imperial');
		await created();

		expect(scene().scene.setMarkers).toHaveBeenLastCalledWith([MARKER]);
		expect(scene().scene.highlight).toHaveBeenCalledWith('olympus');
		expect(scene().scene.setOneFingerPan).toHaveBeenCalledWith(true);
		expect(scene().scene.setUnitSystem).toHaveBeenCalledWith('imperial');
	});
});
