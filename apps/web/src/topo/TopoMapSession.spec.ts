import type { Locale } from '../i18n/locales';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Coordinates } from '../api/contract';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { UnitSystem } from '../units/unitSystem';
import type { TerrainElevationSource } from '../inspection/elevation/TerrainElevationSource';
import { pathOf, type LngLat, type MeasurementDrawing } from './measurement';
import type {
	CreateTopoMapScene,
	MapPoint,
	TopoMapScene,
	TopoSceneRequest,
	TopoSummit,
	TopoZoomDirection
} from './TopoMapScene';
import { sameTopoPlace } from './TopoMapScene';
import { TopoMapSession, type TopoMapStatus } from './TopoMapSession';

const ACONCAGUA: TopoSummit = {
	name: 'Aconcagua',
	latitude: -32.6531,
	longitude: -70.012,
	elevationText: '6,961 m'
};

class FakeScene implements TopoMapScene {
	readonly summits: TopoSummit[] = [];
	readonly shown: boolean[] = [];
	readonly units: UnitSystem[] = [];
	readonly locales: Locale[] = [];
	readonly zooms: TopoZoomDirection[] = [];
	readonly neighbours: (readonly NearbyMountain[])[] = [];
	surroundable = false;
	returns = 0;
	surroundings = 0;
	destroyed = 0;

	setSummit(summit: TopoSummit): void {
		this.summits.push(summit);
	}

	setSummitShown(shown: boolean): void {
		this.shown.push(shown);
	}

	setUnitSystem(system: UnitSystem): void {
		this.units.push(system);
	}

	setLocale(locale: Locale): void {
		this.locales.push(locale);
	}

	project(latitude: number, longitude: number): MapPoint {
		return { x: longitude, y: latitude };
	}

	size() {
		return { width: 800, height: 500 };
	}

	occupied() {
		return [{ left: 1, top: 2, right: 3, bottom: 4 }];
	}

	oneFinger: boolean[] = [];

	setOneFingerPan(enabled: boolean): void {
		this.oneFinger.push(enabled);
	}

	setNeighbours(neighbours: readonly NearbyMountain[]): void {
		this.neighbours.push(neighbours);
	}

	canViewSurroundings(): boolean {
		return this.surroundable;
	}

	viewSurroundings(): void {
		this.surroundings += 1;
	}

	returnToSummit(): void {
		this.returns += 1;
	}

	readonly drawings: (MeasurementDrawing | undefined)[] = [];
	readonly picking: boolean[] = [];
	readonly inspections: (LngLat | undefined)[] = [];
	middle: Coordinates = { latitude: 46.5, longitude: 8.1 };

	showMeasurement(drawing: MeasurementDrawing | undefined): void {
		this.drawings.push(drawing);
	}

	showInspection(place: LngLat | undefined): void {
		this.inspections.push(place);
	}

	setPicking(enabled: boolean): void {
		this.picking.push(enabled);
	}

	center(): Coordinates {
		return this.middle;
	}

	zoom(direction: TopoZoomDirection): void {
		this.zooms.push(direction);
	}

	destroy(): void {
		this.destroyed += 1;
	}
}

/** Hands out a scene per request, resolved or rejected when the test says so. */
class FakeFactory {
	readonly requests: TopoSceneRequest[] = [];
	readonly scenes: FakeScene[] = [];
	private readonly pending: { resolve: () => void; reject: (error: unknown) => void }[] = [];

	readonly create: CreateTopoMapScene = (request) => {
		this.requests.push(request);
		const scene = new FakeScene();
		this.scenes.push(scene);

		return new Promise((resolve, reject) => {
			this.pending.push({ resolve: () => resolve(scene), reject });
		});
	};

	async resolve(index = 0): Promise<void> {
		this.pending[index]!.resolve();
		await flush();
	}

	async reject(error: unknown, index = 0): Promise<void> {
		this.pending[index]!.reject(error);
		await flush();
	}
}

function flush(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

/** Answers each lookup when the test says so, so the order of the answers is the test's to choose. */
class FakeElevationSource implements TerrainElevationSource {
	readonly lookups: {
		place: Coordinates;
		signal: AbortSignal;
		resolve: (meters: number | undefined) => void;
	}[] = [];

	elevationAt(place: Coordinates, signal: AbortSignal): Promise<number | undefined> {
		return new Promise((resolve) => this.lookups.push({ place, signal, resolve }));
	}
}

function start(
	factory: FakeFactory,
	summit = ACONCAGUA,
	unitSystem: UnitSystem = 'metric',
	elevationSource: TerrainElevationSource = new FakeElevationSource()
) {
	const statuses: TopoMapStatus[] = [];
	const container = {} as HTMLElement;
	const session = new TopoMapSession({
		container,
		summit,
		unitSystem,
		locale: 'en',
		createScene: factory.create,
		elevationSource,
		onStatus: (status) => statuses.push(status)
	});

	return { session, statuses, container };
}

afterEach(() => {
	vi.restoreAllMocks();
});

describe('TopoMapSession', () => {
	it('asks for one scene in its container, at the summit it was given', () => {
		const factory = new FakeFactory();
		const { container } = start(factory);

		expect(factory.requests).toHaveLength(1);
		expect(factory.requests[0]!.container).toBe(container);
		expect(factory.requests[0]!.summit).toEqual(ACONCAGUA);
		expect(factory.requests[0]!.signal.aborted).toBe(false);
	});

	it('reports ready when the scene draws, once', async () => {
		const factory = new FakeFactory();
		const { statuses } = start(factory);
		await factory.resolve();

		factory.requests[0]!.events.onReady();
		factory.requests[0]!.events.onReady();

		expect(statuses).toEqual(['ready']);
	});

	it('is loading again from a move to another summit until the scene has drawn it', async () => {
		const factory = new FakeFactory();
		const { session, statuses } = start(factory);
		await factory.resolve();
		const { events } = factory.requests[0]!;
		events.onReady();
		const elsewhere = { ...ACONCAGUA, name: 'Elsewhere', latitude: 10 };

		session.setSummit(elsewhere);
		expect(statuses).toEqual(['ready', 'loading']);
		expect(factory.scenes[0]!.summits).toEqual([elsewhere]);
		session.setSummit({ ...elsewhere, latitude: 11 });
		events.onReady();

		expect(statuses).toEqual(['ready', 'loading', 'ready']);
	});

	it('stays ready when the same summit is only worded again', async () => {
		const factory = new FakeFactory();
		const { session, statuses } = start(factory);
		await factory.resolve();
		factory.requests[0]!.events.onReady();

		session.setSummit({ ...ACONCAGUA, elevationText: '22,838 ft' });
		session.zoom('in');
		session.returnToSummit();

		expect(statuses).toEqual(['ready']);
	});

	it('stays failed through a move to another summit', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const { session, statuses } = start(factory);
		await factory.resolve();
		factory.requests[0]!.events.onFailure(new Error('style unreachable'));

		session.setSummit({ ...ACONCAGUA, latitude: 10 });

		expect(statuses).toEqual(['failed']);
	});

	it('fails a view that never arrives after a move, and recovers in a session of its own', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const first = start(factory);
		await factory.resolve();
		factory.requests[0]!.events.onReady();
		const elsewhere = { ...ACONCAGUA, latitude: 10 };

		first.session.setSummit(elsewhere);
		factory.requests[0]!.events.onFailure(new Error('The base map did not arrive.'));
		first.session.dispose();
		const second = start(factory, elsewhere);
		await factory.resolve(1);
		factory.requests[1]!.events.onReady();

		expect(first.statuses).toEqual(['ready', 'loading', 'failed']);
		expect(factory.scenes[0]!.destroyed).toBe(1);
		expect(factory.requests[1]!.summit).toEqual(elsewhere);
		expect(second.statuses).toEqual(['ready']);
	});

	it('hands a scene the summit moved to while it was being created', async () => {
		const factory = new FakeFactory();
		const { session, statuses } = start(factory);
		const elsewhere = { ...ACONCAGUA, latitude: 10 };

		session.setSummit(elsewhere);
		await factory.resolve();

		expect(factory.scenes[0]!.summits).toEqual([elsewhere]);
		expect(statuses).toEqual([]);
	});

	it('forwards the map controls to the scene once it exists, and ignores them before', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.zoom('in');
		session.returnToSummit();
		await factory.resolve();

		session.zoom('out');
		session.returnToSummit();

		expect(factory.scenes[0]!.zooms).toEqual(['out']);
		expect(factory.scenes[0]!.returns).toBe(1);
	});

	it('destroys its scene on dispose and aborts the request', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();

		session.dispose();
		session.dispose();

		expect(factory.scenes[0]!.destroyed).toBe(1);
		expect(factory.requests[0]!.signal.aborted).toBe(true);
	});

	it('destroys a scene that arrives after dispose, as after a quick switch back to 3D', async () => {
		const factory = new FakeFactory();
		const { session, statuses } = start(factory);

		session.dispose();
		await factory.resolve();
		factory.requests[0]!.events.onReady();

		expect(factory.scenes[0]!.destroyed).toBe(1);
		expect(statuses).toEqual([]);
	});

	it('leaves one live scene when a first session is disposed at once, as Strict Mode does', async () => {
		const factory = new FakeFactory();
		const first = start(factory);
		first.session.dispose();
		start(factory);

		await factory.resolve(0);
		await factory.resolve(1);

		expect(factory.scenes.map((scene) => scene.destroyed)).toEqual([1, 0]);
	});

	it('fails when the scene cannot be created, and says why in the console', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const { statuses } = start(factory);

		await factory.reject(new Error('WebGL unavailable'));

		expect(statuses).toEqual(['failed']);
		expect(error).toHaveBeenCalledOnce();
	});

	it('stays quiet about a creation abandoned by dispose', async () => {
		const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const { session, statuses } = start(factory);

		session.dispose();
		await factory.reject(new DOMException('Aborted', 'AbortError'));

		expect(statuses).toEqual([]);
		expect(error).not.toHaveBeenCalled();
	});

	it('releases a scene that fails, and never reports ready after', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const { statuses } = start(factory);
		await factory.resolve();
		const { events } = factory.requests[0]!;

		events.onFailure(new Error('style unreachable'));
		events.onFailure(new Error('again'));
		events.onReady();

		expect(statuses).toEqual(['failed']);
		expect(factory.scenes[0]!.destroyed).toBe(1);
	});

	it('destroys a scene whose failure is heard before it is handed back', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const { statuses } = start(factory);

		factory.requests[0]!.events.onFailure(new Error('style unreachable'));
		await factory.resolve();

		expect(statuses).toEqual(['failed']);
		expect(factory.scenes[0]!.destroyed).toBe(1);
	});

	it('applies a summit worded again while the scene was being created', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		const imperial = { ...ACONCAGUA, elevationText: '22,838 ft' };

		session.setSummit(imperial);
		await factory.resolve();

		expect(factory.scenes[0]!.summits).toEqual([imperial]);
	});

	it('forwards a changed summit to a live scene, and skips an unchanged one', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();
		const imperial = { ...ACONCAGUA, elevationText: '22,838 ft' };

		session.setSummit({ ...ACONCAGUA });
		session.setSummit(imperial);

		expect(factory.scenes[0]!.summits).toEqual([imperial]);
	});
});

const TORRE: NearbyMountain = {
	slug: 'cerro-torre',
	name: 'Cerro Torre',
	place: 'Argentina',
	elevationMeters: 3133,
	coordinates: { latitude: -49.2906, longitude: -73.099 },
	distanceKm: 4.6
};

describe('TopoMapSession surroundings', () => {
	it('forwards the view to the scene once it exists, and ignores it before', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.viewSurroundings();
		await factory.resolve();

		session.viewSurroundings();

		expect(factory.scenes[0]!.surroundings).toBe(1);
	});

	it('is not offered without a scene, and follows the scene once there is one', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);

		expect(session.canViewSurroundings()).toBe(false);

		await factory.resolve();
		factory.scenes[0]!.surroundable = true;

		expect(session.canViewSurroundings()).toBe(true);
	});

	it('hands the neighbours to a scene that arrives after they were known', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setNeighbours([TORRE]);
		await factory.resolve();

		expect(factory.scenes[0]!.neighbours).toEqual([[TORRE]]);
	});

	it('asks nothing of a scene when there are no neighbours to hand over', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setNeighbours([]);
		await factory.resolve();

		expect(factory.scenes[0]!.neighbours).toEqual([]);
	});

	it('passes on a changed list once, by content, so equal data never moves the camera', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();
		const nearer = { ...TORRE, distanceKm: 3 };

		session.setNeighbours([TORRE]);
		session.setNeighbours([{ ...TORRE, coordinates: { ...TORRE.coordinates } }]);
		session.setNeighbours([nearer]);
		session.setNeighbours([]);

		expect(factory.scenes[0]!.neighbours).toEqual([[TORRE], [nearer], []]);
	});

	it('leaves the camera to the scene when the neighbours change', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();

		session.setNeighbours([TORRE]);

		expect(factory.scenes[0]!.surroundings).toBe(0);
		expect(factory.scenes[0]!.returns).toBe(0);
	});
});

describe('TopoMapSession units', () => {
	it("opens the scene in the reader's units", () => {
		const factory = new FakeFactory();
		start(factory, ACONCAGUA, 'imperial');

		expect(factory.requests[0]!.unitSystem).toBe('imperial');
	});

	it('rewords the scale of a scene already drawn, and only for a real change', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();

		session.setUnitSystem('metric');
		session.setUnitSystem('imperial');
		session.setUnitSystem('imperial');
		session.setUnitSystem('metric');

		expect(factory.scenes[0]!.units).toEqual(['imperial', 'metric']);
	});

	it('catches a scene that arrives after the units changed up to date', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setUnitSystem('imperial');
		await factory.resolve();

		expect(factory.requests[0]!.unitSystem).toBe('metric');
		expect(factory.scenes[0]!.units).toEqual(['imperial']);
	});

	it('leaves a scene that opened in the right units alone', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory, ACONCAGUA, 'imperial');
		session.setUnitSystem('metric');
		session.setUnitSystem('imperial');
		await factory.resolve();

		expect(factory.scenes[0]!.units).toEqual([]);
	});
});

describe('TopoMapSession markers and view', () => {
	it('keeps the summit hidden on a scene that arrives after the reader hid the markers', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setSummitShown(false);
		await factory.resolve();

		session.setSummitShown(false);
		session.setSummitShown(true);

		expect(factory.scenes[0]!.shown).toEqual([false, true]);
	});

	it('asks nothing of a scene left shown, as it is drawn', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setSummitShown(true);
		await factory.resolve();

		expect(factory.scenes[0]!.shown).toEqual([]);
	});

	it('answers where places fall only once there is a scene to ask', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);

		expect(session.project(-49.3, -73)).toBeUndefined();
		expect(session.occupied()).toEqual([]);

		await factory.resolve();

		expect(session.project(-49.3, -73)).toEqual({ x: -73, y: -49.3 });
		expect(session.occupied()).toHaveLength(1);
	});

	it('tells its view listeners when the scene arrives and whenever its view changes', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		const heard = vi.fn();
		const unsubscribe = session.subscribeView(heard);
		await factory.resolve();
		factory.requests[0]!.events.onViewChange();

		expect(heard).toHaveBeenCalledTimes(2);

		unsubscribe();
		factory.requests[0]!.events.onViewChange();

		expect(heard).toHaveBeenCalledTimes(2);
	});

	it('tells its view listeners when a surface drawn over the map changes, never before the scene', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		const heard = vi.fn();
		session.subscribeView(heard);

		session.overlayChanged();
		expect(heard).not.toHaveBeenCalled();

		await factory.resolve();
		heard.mockClear();
		session.overlayChanged();

		expect(heard).toHaveBeenCalledTimes(1);
	});

	it('stays silent once disposed, so marks never chase a map that is gone', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		const heard = vi.fn();
		session.subscribeView(heard);
		await factory.resolve();
		heard.mockClear();

		session.dispose();
		factory.requests[0]!.events.onViewChange();

		expect(heard).not.toHaveBeenCalled();
		expect(session.project(0, 0)).toBeUndefined();
	});
});

describe('moving the session to another mountain', () => {
	const FITZ_ROY: TopoSummit = {
		name: 'Fitz Roy',
		latitude: -49.2714,
		longitude: -72.9406,
		elevationText: '3,405 m'
	};

	it('hands a live scene each destination in order, the last one standing, on the one scene', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();

		session.setSummit(FITZ_ROY);
		session.setSummit(ACONCAGUA);
		session.setSummit(FITZ_ROY);

		expect(factory.scenes).toHaveLength(1);
		expect(factory.scenes[0]!.summits).toEqual([FITZ_ROY, ACONCAGUA, FITZ_ROY]);
		expect(factory.scenes[0]!.destroyed).toBe(0);
	});

	it('opens a scene that arrives late on the latest destination only', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);

		session.setSummit(FITZ_ROY);
		session.setSummit(ACONCAGUA);
		session.setSummit(FITZ_ROY);
		await factory.resolve();

		expect(factory.scenes[0]!.summits).toEqual([FITZ_ROY]);
	});
});

describe('sameTopoPlace', () => {
	it('keeps a place through a change of unit or wording', () => {
		expect(sameTopoPlace(ACONCAGUA, { ...ACONCAGUA, elevationText: '22,838 ft' })).toBe(true);
	});

	it('tells another mountain by its coordinates', () => {
		expect(sameTopoPlace(ACONCAGUA, { ...ACONCAGUA, latitude: -49.27 })).toBe(false);
		expect(sameTopoPlace(ACONCAGUA, { ...ACONCAGUA, longitude: -72.94 })).toBe(false);
	});
});

describe('TopoMapSession one-finger pan', () => {
	it('hands the choice to a scene that arrives after it was made', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setOneFingerPan(true);
		await factory.resolve();

		expect(factory.scenes[0]!.oneFinger).toEqual([true]);
	});

	it('passes each change on once and asks nothing of a scene left as it opened', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();

		session.setOneFingerPan(false);
		session.setOneFingerPan(true);
		session.setOneFingerPan(true);
		session.setOneFingerPan(false);

		expect(factory.scenes[0]!.oneFinger).toEqual([true, false]);
	});
});

describe('TopoMapSession measurement', () => {
	const EIGER = { latitude: 46.5775, longitude: 8.0053 };
	const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
	const MONT_BLANC = { latitude: 45.8327, longitude: 6.8652 };

	async function ready() {
		const factory = new FakeFactory();
		const started = start(factory);
		await factory.resolve();

		return { ...started, factory, scene: factory.scenes[0]!, events: factory.requests[0]!.events };
	}

	it('asks a scene that was never measured on for nothing', async () => {
		const { scene } = await ready();

		expect(scene.drawings).toEqual([]);
		expect(scene.picking).toEqual([]);
	});

	it('keeps picking on while places are added, and turns it off once finished', async () => {
		const { session, scene, events } = await ready();

		session.measurement.start();
		events.onPick(EIGER);
		events.onPick(MATTERHORN);
		events.onPick(MONT_BLANC);
		expect(scene.picking.at(-1)).toBe(true);
		session.measurement.finish();

		expect(scene.picking).toEqual([true, true, true, true, false]);
		expect(session.measurement.snapshot()).toMatchObject({ phase: 'finished' });
		expect(pathOf(session.measurement.snapshot())!.points).toEqual([EIGER, MATTERHORN, MONT_BLANC]);
	});

	it('takes no pick once finished, and takes picks again after a new measurement', async () => {
		const { session, scene, events } = await ready();
		session.measurement.start();
		events.onPick(EIGER);
		events.onPick(MATTERHORN);
		session.measurement.finish();

		events.onPick(MONT_BLANC);
		expect(pathOf(session.measurement.snapshot())!.points).toEqual([EIGER, MATTERHORN]);

		session.measurement.clear();
		events.onPick(MONT_BLANC);

		expect(pathOf(session.measurement.snapshot())!.points).toEqual([MONT_BLANC]);
		expect(scene.picking.at(-1)).toBe(true);
	});

	it('hands the scene each drawing as the measurement changes, and takes it away on stop', async () => {
		const { session, scene, events } = await ready();

		session.measurement.start();
		events.onPick(EIGER);
		events.onPick(MATTERHORN);
		events.onPick(MONT_BLANC);
		session.measurement.undo();
		session.measurement.finish();
		session.measurement.clear();
		session.measurement.stop();

		expect(
			scene.drawings.map(
				(drawing) => drawing && [drawing.endpoints.length, drawing.vertices.length]
			)
		).toEqual([undefined, [1, 0], [2, 0], [2, 1], [2, 0], [2, 0], undefined, undefined]);
		expect(scene.picking.at(-1)).toBe(false);
	});

	it('draws the finished path as it drew it while extending, and clears it with a new measurement', async () => {
		const { session, scene, events } = await ready();
		session.measurement.start();
		events.onPick(EIGER);
		events.onPick(MATTERHORN);
		const extending = scene.drawings.at(-1);

		session.measurement.finish();

		expect(scene.drawings.at(-1)).toEqual(extending);
		session.measurement.clear();
		expect(scene.drawings.at(-1)).toBeUndefined();
	});

	it('takes the middle of the map as the next place', async () => {
		const { session, scene } = await ready();
		scene.middle = { latitude: 10, longitude: 20 };

		session.measurement.start();
		session.pickMapCenter();

		expect(pathOf(session.measurement.snapshot())!.points).toEqual([scene.middle]);
	});

	it('takes no place from a map that is not there', () => {
		const factory = new FakeFactory();
		const { session } = start(factory);

		session.measurement.start();
		session.pickMapCenter();

		expect(session.measurement.snapshot()).toEqual({ phase: 'first' });
	});

	it('draws what was chosen on a scene that arrives after it', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.measurement.start();
		session.measurement.place(EIGER);
		await factory.resolve();

		expect(factory.scenes[0]!.picking).toEqual([true]);
		expect(factory.scenes[0]!.drawings).toHaveLength(1);
		expect(factory.scenes[0]!.drawings[0]?.endpoints).toEqual([[EIGER.longitude, EIGER.latitude]]);
	});

	it('drops a long measurement, finished or not, when the summit changes to another place', async () => {
		const { session, scene } = await ready();
		session.measurement.start();
		session.measurement.place(EIGER);
		session.measurement.place(MATTERHORN);
		session.measurement.place(MONT_BLANC);
		session.measurement.finish();

		session.setSummit({ ...ACONCAGUA, latitude: -49.27, longitude: -72.94 });

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.drawings.at(-1)).toBeUndefined();
		expect(scene.picking.at(-1)).toBe(false);
	});

	it('drops the measurement when the summit changes to another place', async () => {
		const { session, scene } = await ready();
		session.measurement.start();
		session.measurement.place(EIGER);

		session.setSummit({ ...ACONCAGUA, latitude: -49.27, longitude: -72.94 });

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.drawings.at(-1)).toBeUndefined();
		expect(scene.picking.at(-1)).toBe(false);
	});

	it('keeps the measurement through a change of unit, which rewords the same place', async () => {
		const { session } = await ready();
		session.measurement.start();
		session.measurement.place(EIGER);

		session.setSummit({ ...ACONCAGUA, elevationText: '22,838 ft' });
		session.setUnitSystem('imperial');

		expect(pathOf(session.measurement.snapshot())!.points).toEqual([EIGER]);
	});

	it('keeps it through the controls that only move the camera', async () => {
		const { session } = await ready();
		session.measurement.start();
		session.measurement.place(EIGER);
		session.measurement.place(MATTERHORN);
		session.measurement.place(MONT_BLANC);
		const before = session.measurement.snapshot();

		session.returnToSummit();
		session.viewSurroundings();
		session.setSummitShown(false);
		session.zoom('in');

		expect(session.measurement.snapshot()).toBe(before);
	});

	it('stops telling the scene once disposed, and gives the scene no more picks to act on', async () => {
		const { session, scene, events } = await ready();
		session.measurement.start();
		const drawn = scene.drawings.length;

		session.dispose();
		session.measurement.place(EIGER);
		events.onPick(MATTERHORN);

		expect(scene.drawings).toHaveLength(drawn);
		expect(scene.destroyed).toBe(1);
	});

	it('starts a retry with no measurement, since each attempt is its own session', async () => {
		const factory = new FakeFactory();
		const first = start(factory);
		await factory.resolve();
		first.session.measurement.start();
		first.session.measurement.place(EIGER);
		first.session.dispose();

		const second = start(factory);
		await factory.resolve(1);

		expect(second.session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(factory.scenes[1]!.drawings).toEqual([]);
	});
});

describe('TopoMapSession inspection', () => {
	const EIGER = { latitude: 46.5775, longitude: 8.0053 };
	const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };

	async function ready() {
		const factory = new FakeFactory();
		const started = start(factory);
		await factory.resolve();

		return { ...started, factory, scene: factory.scenes[0]!, events: factory.requests[0]!.events };
	}

	it('asks a scene that was never inspected on for nothing', async () => {
		const { scene } = await ready();

		expect(scene.inspections).toEqual([]);
		expect(scene.picking).toEqual([]);
	});

	it('turns picking on as soon as it starts, and keeps it on while places are replaced', async () => {
		const { session, scene, events } = await ready();

		session.inspection.start();
		events.onPick(EIGER);
		events.onPick(MATTERHORN);

		expect(scene.picking).toEqual([true, true, true]);
		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: MATTERHORN });
	});

	it('marks the place selected, replaces it, and takes it away on stop', async () => {
		const { session, scene, events } = await ready();

		session.inspection.start();
		events.onPick(EIGER);
		events.onPick(MATTERHORN);
		session.inspection.stop();

		expect(scene.inspections).toEqual([
			undefined,
			[EIGER.longitude, EIGER.latitude],
			[MATTERHORN.longitude, MATTERHORN.latitude],
			undefined
		]);
		expect(scene.picking.at(-1)).toBe(false);
	});

	it('takes the middle of the map as the place', async () => {
		const { session, scene } = await ready();
		scene.middle = { latitude: 10, longitude: 20 };

		session.inspection.start();
		session.pickMapCenter();

		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: scene.middle });
	});

	it('draws what was selected on a scene that arrives after it', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.inspection.start();
		session.inspection.select(EIGER);
		await factory.resolve();

		expect(factory.scenes[0]!.picking).toEqual([true]);
		expect(factory.scenes[0]!.inspections).toEqual([[EIGER.longitude, EIGER.latitude]]);
	});

	it('drops the place when the summit changes to another place, and keeps it through a unit change', async () => {
		const { session, scene } = await ready();
		session.inspection.start();
		session.inspection.select(EIGER);

		session.setSummit({ ...ACONCAGUA, elevationText: '22,838 ft' });
		session.setUnitSystem('imperial');
		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: EIGER });

		session.setSummit({ ...ACONCAGUA, latitude: -49.27, longitude: -72.94 });

		expect(session.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.inspections.at(-1)).toBeUndefined();
		expect(scene.picking.at(-1)).toBe(false);
	});

	it('keeps the place through the controls that only move the camera', async () => {
		const { session } = await ready();
		session.inspection.start();
		session.inspection.select(EIGER);
		const before = session.inspection.snapshot();

		session.returnToSummit();
		session.viewSurroundings();
		session.setSummitShown(false);
		session.zoom('in');

		expect(session.inspection.snapshot()).toBe(before);
	});

	it('stops telling the scene once disposed, and gives the scene no more picks to act on', async () => {
		const { session, scene, events } = await ready();
		session.inspection.start();
		const drawn = scene.inspections.length;

		session.dispose();
		session.inspection.select(EIGER);
		events.onPick(MATTERHORN);

		expect(scene.inspections).toHaveLength(drawn);
		expect(scene.destroyed).toBe(1);
	});

	it('starts a retry with no inspection, since each attempt is its own session', async () => {
		const factory = new FakeFactory();
		const first = start(factory);
		await factory.resolve();
		first.session.inspection.start();
		first.session.inspection.select(EIGER);
		first.session.dispose();

		const second = start(factory);
		await factory.resolve(1);

		expect(second.session.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(factory.scenes[1]!.inspections).toEqual([]);
	});
});

describe('TopoMapSession tools', () => {
	const EIGER = { latitude: 46.5775, longitude: 8.0053 };
	const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };

	async function ready() {
		const factory = new FakeFactory();
		const started = start(factory);
		await factory.resolve();

		return { ...started, scene: factory.scenes[0]!, events: factory.requests[0]!.events };
	}

	it('stops the measurement, and takes its overlay away, when an inspection starts', async () => {
		const { session, scene, events } = await ready();
		session.measurement.start();
		events.onPick(EIGER);

		session.inspection.start();

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(session.inspection.snapshot()).toEqual({ phase: 'awaiting' });
		expect(scene.drawings.at(-1)).toBeUndefined();
		expect(scene.picking.at(-1)).toBe(true);
	});

	it('stops the inspection, and takes its marker away, when a measurement starts', async () => {
		const { session, scene, events } = await ready();
		session.inspection.start();
		events.onPick(EIGER);

		session.measurement.start();

		expect(session.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(session.measurement.snapshot()).toEqual({ phase: 'first' });
		expect(scene.inspections.at(-1)).toBeUndefined();
		expect(scene.picking.at(-1)).toBe(true);
	});

	it('hands a pick to the tool that is on and to no other', async () => {
		const { session, events } = await ready();

		session.measurement.start();
		events.onPick(EIGER);
		session.inspection.start();
		events.onPick(MATTERHORN);

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: MATTERHORN });

		session.measurement.start();
		events.onPick(EIGER);

		expect(session.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(pathOf(session.measurement.snapshot())!.points).toEqual([EIGER]);
	});

	it('takes no pick when neither tool is on', async () => {
		const { session, events } = await ready();

		events.onPick(EIGER);

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(session.inspection.snapshot()).toEqual({ phase: 'inactive' });
	});

	it('leaves no tool on when the one that was on is stopped', async () => {
		const { session, scene } = await ready();
		session.measurement.start();
		session.inspection.start();

		session.inspection.stop();

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.picking.at(-1)).toBe(false);
		expect(scene.drawings.at(-1)).toBeUndefined();
		expect(scene.inspections.at(-1)).toBeUndefined();
	});

	it('keeps picking on through a switch, so the map never drops a pick between tools', async () => {
		const { session, scene } = await ready();
		session.measurement.start();
		const before = scene.picking.length;

		session.inspection.start();

		expect(scene.picking.slice(before)).not.toContain(false);
	});
});

describe('TopoMapSession terrain elevation', () => {
	const EIGER = { latitude: 46.5775, longitude: 8.0053 };
	const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };

	async function ready() {
		const factory = new FakeFactory();
		const source = new FakeElevationSource();
		const started = start(factory, ACONCAGUA, 'metric', source);
		await factory.resolve();

		return {
			...started,
			source,
			scene: factory.scenes[0]!,
			events: factory.requests[0]!.events
		};
	}

	it('looks nothing up until a place is selected', async () => {
		const { session, source } = await ready();

		session.inspection.start();

		expect(source.lookups).toEqual([]);
		expect(session.elevation.snapshot()).toEqual({ phase: 'idle' });
	});

	it('shows the place at once, marks it, and looks its height up beside it', async () => {
		const { session, scene, source, events } = await ready();
		session.inspection.start();

		events.onPick(EIGER);

		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: EIGER });
		expect(scene.inspections.at(-1)).toEqual([EIGER.longitude, EIGER.latitude]);
		expect(session.elevation.snapshot()).toEqual({ phase: 'loading', place: EIGER });
		expect(source.lookups.map(({ place }) => place)).toEqual([EIGER]);

		source.lookups[0]!.resolve(2950);
		await flush();

		expect(session.elevation.snapshot()).toEqual({
			phase: 'available',
			place: EIGER,
			meters: 2950
		});
	});

	it('looks up the middle of the map when that is the place taken', async () => {
		const { session, scene, source } = await ready();
		session.inspection.start();

		session.pickMapCenter();

		expect(source.lookups.map(({ place }) => place)).toEqual([scene.middle]);
	});

	it('shows the height of the latest place when the first one answers last', async () => {
		const { session, source, events } = await ready();
		session.inspection.start();

		events.onPick(EIGER);
		events.onPick(MATTERHORN);
		source.lookups[1]!.resolve(4468);
		await flush();
		source.lookups[0]!.resolve(2950);
		await flush();

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(session.elevation.snapshot()).toEqual({
			phase: 'available',
			place: MATTERHORN,
			meters: 4468
		});
	});

	it('leaves the inspection and the map as they are when the lookup fails', async () => {
		vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const factory = new FakeFactory();
		const { session, statuses } = start(factory, ACONCAGUA, 'metric', {
			elevationAt: () => Promise.reject(new Error('offline'))
		});
		await factory.resolve();
		session.inspection.start();

		session.inspection.select(EIGER);
		await flush();

		expect(session.elevation.snapshot()).toEqual({ phase: 'unavailable', place: EIGER });
		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: EIGER });
		expect(factory.scenes[0]!.inspections.at(-1)).toEqual([EIGER.longitude, EIGER.latitude]);
		expect(factory.scenes[0]!.destroyed).toBe(0);
		expect(statuses).not.toContain('failed');
	});

	it('drops the lookup, and goes idle, when the inspection stops', async () => {
		const { session, source, events } = await ready();
		session.inspection.start();
		events.onPick(EIGER);

		session.inspection.stop();
		source.lookups[0]!.resolve(2950);
		await flush();

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(session.elevation.snapshot()).toEqual({ phase: 'idle' });
	});

	it('drops the lookup when a measurement starts, which stops the inspection', async () => {
		const { session, source, events } = await ready();
		session.inspection.start();
		events.onPick(EIGER);

		session.measurement.start();

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(session.elevation.snapshot()).toEqual({ phase: 'idle' });
	});

	it('drops the lookup when the summit moves to another place', async () => {
		const { session, source, events } = await ready();
		session.inspection.start();
		events.onPick(EIGER);

		session.setSummit({ ...ACONCAGUA, latitude: -49.2712, longitude: -73.0432 });

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(session.elevation.snapshot()).toEqual({ phase: 'idle' });
	});

	it('keeps the height when the summit is only reworded, and when the units change', async () => {
		const { session, source, events } = await ready();
		session.inspection.start();
		events.onPick(EIGER);
		source.lookups[0]!.resolve(2950);
		await flush();
		const before = session.elevation.snapshot();

		session.setSummit({ ...ACONCAGUA, elevationText: '22,837 ft' });
		session.setUnitSystem('imperial');

		expect(session.elevation.snapshot()).toBe(before);
		expect(source.lookups).toHaveLength(1);
	});

	it('abandons the lookup when it is disposed, and never tells anyone of its answer', async () => {
		const { session, source, events } = await ready();
		session.inspection.start();
		events.onPick(EIGER);
		const listener = vi.fn();
		session.elevation.subscribe(listener);

		session.dispose();
		source.lookups[0]!.resolve(2950);
		await flush();

		expect(source.lookups[0]!.signal.aborted).toBe(true);
		expect(listener).not.toHaveBeenCalled();
	});

	it('starts a retry with no height, since each attempt is its own session', async () => {
		const { session, factory } = await readyWithFactory();
		session.inspection.start();
		session.inspection.select(EIGER);
		session.dispose();

		const second = start(factory);
		await factory.resolve(1);

		expect(second.session.elevation.snapshot()).toEqual({ phase: 'idle' });
	});

	async function readyWithFactory() {
		const factory = new FakeFactory();
		const started = start(factory);
		await factory.resolve();

		return { ...started, factory };
	}
});

describe('TopoMapSession context menu', () => {
	const EIGER = { latitude: 46.5775, longitude: 8.0053 };
	const MATTERHORN = { latitude: 45.9763, longitude: 7.6586 };
	const AT = { x: 120, y: 80 };

	async function ready() {
		const factory = new FakeFactory();
		const source = new FakeElevationSource();
		const started = start(factory, ACONCAGUA, 'metric', source);
		await factory.resolve();

		return {
			...started,
			source,
			scene: factory.scenes[0]!,
			events: factory.requests[0]!.events
		};
	}

	it('opens at the place and spot the scene reports, wrapped into range', async () => {
		const { session, events } = await ready();

		events.onContextMenu({ latitude: -20, longitude: 190 }, AT);

		expect(session.contextMenu.snapshot()).toEqual({
			place: { latitude: -20, longitude: -170 },
			at: AT
		});
	});

	it('opens again at a new place', async () => {
		const { session, events } = await ready();

		events.onContextMenu(EIGER, AT);
		events.onContextMenu(MATTERHORN, { x: 5, y: 6 });

		expect(session.contextMenu.snapshot()).toEqual({ place: MATTERHORN, at: { x: 5, y: 6 } });
	});

	it('leaves tools, the picking mode and the lookups alone while it is open', async () => {
		const { session, scene, source, events } = await ready();
		session.measurement.start();
		events.onPick(EIGER);
		const measurement = session.measurement.snapshot();
		const picking = scene.picking.length;

		events.onContextMenu(MATTERHORN, AT);

		expect(session.measurement.snapshot()).toBe(measurement);
		expect(session.inspection.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.picking).toHaveLength(picking);
		expect(source.lookups).toEqual([]);
	});

	it('starts Point info on the place, looks its height up, and closes', async () => {
		const { session, source, events } = await ready();
		events.onContextMenu(MATTERHORN, AT);

		session.inspectHere();

		expect(session.contextMenu.snapshot()).toBeUndefined();
		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: MATTERHORN });
		expect(source.lookups.map((lookup) => lookup.place)).toEqual([MATTERHORN]);
	});

	it('replaces the place of an inspection that is already on', async () => {
		const { session, events } = await ready();
		session.inspection.start();
		session.inspection.select(EIGER);
		events.onContextMenu(MATTERHORN, AT);

		session.inspectHere();

		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: MATTERHORN });
	});

	it('stops a measurement only once Point info here is chosen', async () => {
		const { session, scene, events } = await ready();
		session.measurement.start();
		events.onPick(EIGER);
		events.onContextMenu(MATTERHORN, AT);
		expect(session.measurement.snapshot().phase).not.toBe('inactive');

		session.inspectHere();

		expect(session.measurement.snapshot()).toEqual({ phase: 'inactive' });
		expect(scene.drawings.at(-1)).toBeUndefined();
		expect(session.inspection.snapshot()).toEqual({ phase: 'selected', place: MATTERHORN });
	});

	it('does nothing for Point info here once the menu is closed', async () => {
		const { session } = await ready();

		session.inspectHere();

		expect(session.inspection.snapshot()).toEqual({ phase: 'inactive' });
	});

	it('closes when the map moves or changes size, but not for a card that appears over it', async () => {
		const { session, events } = await ready();
		events.onContextMenu(EIGER, AT);

		session.overlayChanged();
		expect(session.contextMenu.snapshot()).toBeDefined();

		events.onViewChange();
		expect(session.contextMenu.snapshot()).toBeUndefined();
	});

	it('closes when the summit changes to another place, not for a rewording', async () => {
		const { session, events } = await ready();
		events.onContextMenu(EIGER, AT);

		session.setSummit({ ...ACONCAGUA, elevationText: '22,838 ft' });
		expect(session.contextMenu.snapshot()).toBeDefined();

		session.setSummit({ ...ACONCAGUA, latitude: 1, longitude: 2 });
		expect(session.contextMenu.snapshot()).toBeUndefined();
	});

	it('is gone with the session', async () => {
		const { session, events } = await ready();
		events.onContextMenu(EIGER, AT);

		session.dispose();

		expect(session.contextMenu.snapshot()).toBeUndefined();
	});
});

describe('TopoMapSession language', () => {
	it('rewords the scene already drawn, keeping it and the measurement on it', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		await factory.resolve();
		session.measurement.start();
		session.measurement.place({ latitude: -32.65, longitude: -70.01 });
		const measured = session.measurement.snapshot();

		session.setLocale('en');
		session.setLocale('es');

		expect(factory.requests).toHaveLength(1);
		expect(factory.scenes[0]!.locales).toEqual(['es']);
		expect(factory.scenes[0]!.destroyed).toBe(0);
		expect(session.measurement.snapshot()).toBe(measured);
	});

	it('catches up a scene that arrives after the language changed', async () => {
		const factory = new FakeFactory();
		const { session } = start(factory);
		session.setLocale('es');
		await factory.resolve();

		expect(factory.requests[0]!.locale).toBe('en');
		expect(factory.scenes[0]!.locales).toEqual(['es']);
	});
});
