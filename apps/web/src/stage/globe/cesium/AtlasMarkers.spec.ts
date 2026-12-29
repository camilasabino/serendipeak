import * as cesium from 'cesium';
import { describe, expect, it, vi } from 'vitest';
import { ATLAS_MARKER_STYLE, type AtlasMarker, type ScreenBox } from '../atlasMarkers';
import { LABEL_DECLUTTER } from '../labelDeclutter';
import { CONTROL_GUTTER_REM, SUMMIT_MARKER_STYLE, type SummitSprite } from '../marker';
import { MARKER_HIT, resolveMarkerHit } from '../markerHits';
import { ATLAS_LAYER_NAME, AtlasMarkers } from './AtlasMarkers';
import type { CesiumModule } from './CesiumModule';

const { Cartesian2, Cartesian3, DataSourceCollection, Ellipsoid, EntityCollection, JulianDate } =
	cesium;

// The collection takes a data source a microtask after it is added, as Cesium's own does.
const attached = () => new Promise<void>((resolve) => setTimeout(resolve));

const VERTICAL_FOV_RADIANS = Math.PI / 3;
const NOW = JulianDate.now();

const OLYMPUS: AtlasMarker = {
	slug: 'mount-olympus',
	name: 'Mount Olympus',
	latitude: 40.0857,
	longitude: 22.3583,
	elevationMeters: 2918
};
const ACONCAGUA: AtlasMarker = {
	slug: 'aconcagua',
	name: 'Aconcagua',
	latitude: -32.6531,
	longitude: -70.012,
	elevationMeters: 6961
};
const MONT_BLANC: AtlasMarker = {
	slug: 'mont-blanc',
	name: 'Mont Blanc',
	latitude: 45.8326,
	longitude: 6.8652,
	elevationMeters: 4806
};

// Two summits 4.6 km apart on the Argentina-Chile border, the closest pair in the catalog.
const FITZ_ROY: AtlasMarker = {
	slug: 'fitz-roy',
	name: 'Fitz Roy',
	latitude: -49.2712498,
	longitude: -73.0432115,
	elevationMeters: 3405
};
const CERRO_TORRE: AtlasMarker = {
	slug: 'cerro-torre',
	name: 'Cerro Torre',
	latitude: -49.2906,
	longitude: -73.09901,
	elevationMeters: 3133
};

// Close to the plate's face at 13 px: decluttering only needs plates of a realistic size.
const CHARACTER_PIXELS = 7;
const PLATE_HEIGHT = 24;
const PLATE_INSET = 6;

function plateSprite(name: string, ratio: number): SummitSprite {
	return {
		image: `plate:${name}@${ratio}`,
		width: name.length * CHARACTER_PIXELS + 20 + 2 * PLATE_INSET,
		height: PLATE_HEIGHT + 2 * PLATE_INSET,
		bottomInset: PLATE_INSET
	};
}

// Settles as soon as it is asked for, so what the labels make room for can be read straight after a
// pass; a plate drawn later has its own tests.
function atOnce(sprite: SummitSprite): Promise<SummitSprite> {
	return { then: (land: (sprite: SummitSprite) => void) => land(sprite) } as never;
}

const PILL_WIDTH = 160;
const PILL_HEIGHT = 62;
const PILL_INSET = 14;

function dotSprite(state: string, ratio: number) {
	return { image: `dot:${state}@${ratio}`, width: 14, height: 14, bottomInset: 0 };
}

// The pill resolves on a later turn, as drawing waits for fonts; `hold` keeps it from resolving.
function fakeSprites() {
	const waiting: (() => void)[] = [];
	let hold = false;
	const pill = vi.fn(async (name: string, elevation: string) => {
		if (hold) {
			await new Promise<void>((resolve) => waiting.push(resolve));
		}
		return {
			image: `pill:${name}:${elevation}`,
			width: PILL_WIDTH,
			height: PILL_HEIGHT,
			bottomInset: PILL_INSET
		};
	});

	return {
		dot: vi.fn(dotSprite),
		namePlate: vi.fn((name: string, ratio: number) => atOnce(plateSprite(name, ratio))),
		pill,
		holdPills: () => {
			hold = true;
		},
		releasePills: () => {
			hold = false;
			waiting.splice(0).forEach((resolve) => resolve());
		}
	};
}

function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
	return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

interface FakeCamera {
	positionWC: cesium.Cartesian3;
	directionWC: cesium.Cartesian3;
	upWC: cesium.Cartesian3;
}

function surfaceFrame(latitude: number, longitude: number) {
	const frame = cesium.Transforms.eastNorthUpToFixedFrame(
		Cartesian3.fromDegrees(longitude, latitude)
	);
	const column = (index: number) =>
		Cartesian3.normalize(
			cesium.Matrix4.getColumn(frame, index, new cesium.Cartesian4()) as never,
			new Cartesian3()
		);

	return { east: column(0), north: column(1), up: column(2) };
}

function lookDown(camera: FakeCamera, latitude: number, longitude: number, heightMeters: number) {
	const { north, up } = surfaceFrame(latitude, longitude);
	Cartesian3.clone(Cartesian3.fromDegrees(longitude, latitude, heightMeters), camera.positionWC);
	Cartesian3.negate(up, camera.directionWC);
	Cartesian3.clone(north, camera.upWC);
}

function lookNorth(camera: FakeCamera, latitude: number, longitude: number, heightMeters: number) {
	const { north, up } = surfaceFrame(latitude, longitude);
	Cartesian3.clone(Cartesian3.fromDegrees(longitude, latitude, heightMeters), camera.positionWC);
	Cartesian3.clone(north, camera.directionWC);
	Cartesian3.clone(up, camera.upWC);
}

// A bare pinhole, deliberately without any visibility test of its own: like a projection matrix,
// it places points behind the camera or beyond the horizon somewhere on the image plane too.
function pinhole(camera: FakeCamera, canvas: { clientWidth: number; clientHeight: number }) {
	return (position: cesium.Cartesian3, result: cesium.Cartesian2) => {
		const toPoint = Cartesian3.subtract(position, camera.positionWC, new Cartesian3());
		const depth = Cartesian3.dot(toPoint, camera.directionWC);
		if (Math.abs(depth) < 1e-9) {
			return undefined;
		}
		const right = Cartesian3.cross(camera.directionWC, camera.upWC, new Cartesian3());
		const focal = canvas.clientHeight / 2 / Math.tan(VERTICAL_FOV_RADIANS / 2);
		result.x = canvas.clientWidth / 2 + (focal * Cartesian3.dot(toPoint, right)) / depth;
		result.y = canvas.clientHeight / 2 - (focal * Cartesian3.dot(toPoint, camera.upWC)) / depth;

		return result;
	};
}

function setup(canvasWidth = 800, reserved?: () => readonly ScreenBox[]) {
	const camera: FakeCamera = {
		positionWC: new Cartesian3(),
		directionWC: new Cartesian3(),
		upWC: new Cartesian3()
	};
	lookDown(camera, 20, 10, 11_000_000);
	const canvas = { width: canvasWidth, clientWidth: 800, clientHeight: 600 };
	let destroyed = false;
	const requestRender = vi.fn();
	const viewer = {
		camera,
		entities: new EntityCollection(),
		dataSources: new DataSourceCollection(),
		scene: {
			canvas,
			globe: { ellipsoid: Ellipsoid.WGS84, depthTestAgainstTerrain: false },
			requestRender
		},
		isDestroyed: () => destroyed
	};
	const listeners = new Set<() => void>();
	const listen = vi.fn((onChange: () => void) => {
		listeners.add(onChange);
		return () => {
			listeners.delete(onChange);
		};
	});
	const project = pinhole(camera, canvas);
	const refreshed = vi.fn();
	const sprites = fakeSprites();
	const markers = new AtlasMarkers(cesium as unknown as CesiumModule, viewer as never, {
		listen,
		project,
		sprites,
		refreshed,
		reserved
	});

	return {
		markers,
		viewer,
		camera,
		canvas,
		listen,
		listeners,
		project,
		refreshed,
		requestRender,
		sprites,
		/** What the scene's view-change listener does after the camera moved or the canvas resized. */
		viewChanged: () => [...listeners].forEach((listener) => listener()),
		destroyViewer: () => {
			destroyed = true;
		},
		layer: () => viewer.dataSources.getByName(ATLAS_LAYER_NAME)[0],
		entity: (slug: string) =>
			viewer.dataSources.getByName(ATLAS_LAYER_NAME)[0]?.entities.getById(slug),
		plate: (slug: string) =>
			viewer.dataSources.getByName(ATLAS_LAYER_NAME)[0]?.entities.getById(`${slug} name`),
		visible: () =>
			markers
				.read()!
				.markers.filter((marker) => marker.visible)
				.map((marker) => marker.slug)
				.sort()
	};
}

describe('AtlasMarkers layer', () => {
	it('creates nothing until markers are set, as on a mountain page', async () => {
		const { markers, viewer, listen } = setup();

		markers.set(undefined);

		expect(viewer.dataSources.length).toBe(0);
		expect(listen).not.toHaveBeenCalled();
		expect(markers.read()).toMatchObject({ shown: false, layers: 0, entities: 0, markers: [] });
	});

	it('adds a dot and a name plate per marker, keyed by slug, in its own data source', async () => {
		const { markers, viewer, layer } = setup();

		markers.set([OLYMPUS, ACONCAGUA, MONT_BLANC]);
		await attached();

		expect(viewer.dataSources.length).toBe(1);
		expect(
			layer()!
				.entities.values.map((entity) => entity.id)
				.sort()
		).toEqual([
			'aconcagua',
			'aconcagua name',
			'mont-blanc',
			'mont-blanc name',
			'mount-olympus',
			'mount-olympus name'
		]);
		expect(viewer.entities.values).toHaveLength(0);
		expect(markers.read()).toMatchObject({ shown: true, layers: 1, entities: 3 });
	});

	it('places each marker at its catalog elevation, unclamped, with no depth override on its dot', async () => {
		const { markers, entity } = setup();

		markers.set([MONT_BLANC]);
		await attached();

		const marker = entity(MONT_BLANC.slug)!;
		expect(marker.position!.getValue(NOW)).toEqual(
			Cartesian3.fromDegrees(MONT_BLANC.longitude, MONT_BLANC.latitude, MONT_BLANC.elevationMeters)
		);
		expect(marker.billboard!.heightReference!.getValue(NOW)).toBe(cesium.HeightReference.NONE);
		expect(marker.billboard!.disableDepthTestDistance).toBeUndefined();
	});

	it('names a marker on a plate at the same place, which terrain in front never cuts', async () => {
		const { markers, camera, viewChanged, entity, plate, sprites } = setup();
		markers.set([MONT_BLANC]);
		await attached();
		expect(sprites.namePlate).not.toHaveBeenCalled();

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		viewChanged();

		const name = plate(MONT_BLANC.slug)!;
		expect(name.label).toBeUndefined();
		expect(name.position!.getValue(NOW)).toEqual(entity(MONT_BLANC.slug)!.position!.getValue(NOW));
		expect(name.billboard!.image!.getValue(NOW)).toBe('plate:Mont Blanc@1');
		expect(name.billboard!.heightReference!.getValue(NOW)).toBe(cesium.HeightReference.NONE);
		expect(name.billboard!.disableDepthTestDistance!.getValue(NOW)).toBe(Number.POSITIVE_INFINITY);
	});

	it('draws each plate once, when its name first comes within the label distance', async () => {
		const { markers, camera, viewChanged, sprites } = setup();
		markers.set([MONT_BLANC, OLYMPUS]);
		await attached();

		for (const height of [300_000, 11_000_000, 200_000]) {
			lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, height);
			viewChanged();
		}

		expect(sprites.namePlate.mock.calls).toEqual([['Mont Blanc', 1]]);
	});

	it('shows a plate that took a while to draw, unless its name changed meanwhile', async () => {
		const { markers, camera, viewChanged, plate, sprites } = setup();
		const waiting: ((sprite: SummitSprite) => void)[] = [];
		sprites.namePlate.mockImplementation(() => new Promise((land) => waiting.push(land)));
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		markers.set([MONT_BLANC]);
		await attached();
		expect(markers.read()!.markers[0]).toMatchObject({ visible: true, labelShown: false });

		markers.set([{ ...MONT_BLANC, name: 'Monte Bianco' }]);
		waiting[0]!(plateSprite('Mont Blanc', 1));
		await attached();
		expect(plate(MONT_BLANC.slug)!.show).toBe(false);

		waiting[1]!(plateSprite('Monte Bianco', 1));
		await attached();
		expect(plate(MONT_BLANC.slug)!.show).toBe(true);
		expect(plate(MONT_BLANC.slug)!.billboard!.image!.getValue(NOW)).toBe('plate:Monte Bianco@1');
		viewChanged();
		expect(waiting).toHaveLength(2);
	});

	it('leaves the dot alone when its plate cannot be drawn', async () => {
		const { markers, camera, visible, sprites } = setup();
		sprites.namePlate.mockImplementation(() => Promise.reject(new Error('no canvas')));
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);

		markers.set([MONT_BLANC]);
		await attached();

		expect(visible()).toEqual([MONT_BLANC.slug]);
		expect(markers.read()!.markers[0]!.labelShown).toBe(false);
	});

	it('keeps names off the controls and panels over the stage', async () => {
		let boxes: ScreenBox[] = [];
		const { markers, camera, viewChanged } = setup(800, () => boxes);
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		markers.set([MONT_BLANC]);
		await attached();
		const [free] = markers.read()!.markers;
		expect(free!.labelShown).toBe(true);

		boxes = [free!.label!];
		viewChanged();

		expect(markers.read()!.markers[0]).toMatchObject({ visible: true, labelSuppressed: true });
	});

	it('draws every marker the same: one shared resting dot sprite, no point', async () => {
		const { markers, entity, sprites } = setup();

		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		for (const marker of [OLYMPUS, ACONCAGUA]) {
			const { billboard, point } = entity(marker.slug)!;
			expect(point).toBeUndefined();
			expect(billboard!.image!.getValue(NOW)).toBe('dot:rest@1');
			expect(billboard!.scaleByDistance!.getValue(NOW)).toEqual(
				new cesium.NearFarScalar(
					ATLAS_MARKER_STYLE.pointNearMeters,
					1,
					ATLAS_MARKER_STYLE.pointFarMeters,
					ATLAS_MARKER_STYLE.pointFarScale
				)
			);
		}
		expect(new Set(sprites.dot.mock.calls.map(([state]) => state))).toEqual(new Set(['rest']));
	});

	it('shows an empty layer for an empty index', async () => {
		const { markers } = setup();

		markers.set([]);
		await attached();

		expect(markers.read()).toMatchObject({ shown: true, layers: 1, entities: 0, markers: [] });
	});

	it('leaves the terrain depth test as the scene has it', async () => {
		const { markers, viewer } = setup();

		markers.set([OLYMPUS]);
		await attached();

		expect(viewer.scene.globe.depthTestAgainstTerrain).toBe(false);
		expect(markers.read()!.depthTestAgainstTerrain).toBe(false);
	});
});

describe('AtlasMarkers visibility', () => {
	it('hides a marker beyond the horizon though it projects inside the canvas', async () => {
		const { markers, project, entity, visible } = setup();

		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		const projected = project(
			Cartesian3.fromDegrees(ACONCAGUA.longitude, ACONCAGUA.latitude, ACONCAGUA.elevationMeters),
			new Cartesian2()
		)!;
		expect(projected.x).toBeGreaterThan(0);
		expect(projected.x).toBeLessThan(800);
		expect(projected.y).toBeGreaterThan(0);
		expect(projected.y).toBeLessThan(600);
		expect(visible()).toEqual(['mount-olympus']);
		expect(entity(ACONCAGUA.slug)!.show).toBe(false);
		expect(entity(OLYMPUS.slug)!.show).toBe(true);
	});

	it('hides a marker in front of the camera and above the horizon but outside the canvas', async () => {
		const { markers, camera, viewChanged, visible } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 1_000_000);
		viewChanged();

		expect(visible()).toEqual(['mont-blanc']);
	});

	it('hides a marker behind the camera though its mirror image lands inside the canvas', async () => {
		const { markers, camera, viewChanged, project, visible } = setup();
		const south = { ...MONT_BLANC, slug: 'south', latitude: 45.38, elevationMeters: 4000 };
		const north = { ...MONT_BLANC, slug: 'north', latitude: 46.28, elevationMeters: 4000 };
		markers.set([south, north]);
		await attached();

		lookNorth(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 3000);
		viewChanged();

		const mirrored = project(
			Cartesian3.fromDegrees(south.longitude, south.latitude, south.elevationMeters),
			new Cartesian2()
		)!;
		expect(mirrored.x).toBeCloseTo(400, 0);
		expect(mirrored.y).toBeGreaterThan(0);
		expect(mirrored.y).toBeLessThan(600);
		expect(visible()).toEqual(['north']);
	});

	it('reports where each visible marker projects, and no position for hidden ones', async () => {
		const { markers, project } = setup();

		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		const expected = project(
			Cartesian3.fromDegrees(OLYMPUS.longitude, OLYMPUS.latitude, OLYMPUS.elevationMeters),
			new Cartesian2()
		)!;
		const reading = markers.read()!;
		expect(reading.markers.find((marker) => marker.slug === OLYMPUS.slug)!.window).toEqual({
			x: expected.x,
			y: expected.y
		});
		expect(
			reading.markers.find((marker) => marker.slug === ACONCAGUA.slug)!.window
		).toBeUndefined();
	});

	it('follows the camera as it turns to the other side of the globe', async () => {
		const { markers, camera, viewChanged, visible } = setup();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();
		expect(visible()).toEqual(['mount-olympus']);

		lookDown(camera, -20, -60, 11_000_000);
		viewChanged();

		expect(visible()).toEqual(['aconcagua']);
	});

	it('rejects a marker the canvas no longer covers after a resize, and takes it back after', async () => {
		const { markers, camera, canvas, viewChanged, visible } = setup();
		const east = { ...MONT_BLANC, slug: 'east', longitude: MONT_BLANC.longitude + 7.7 };
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 1_000_000);
		markers.set([MONT_BLANC, east]);
		await attached();
		expect(visible()).toEqual(['east', 'mont-blanc']);

		canvas.clientWidth = 500;
		viewChanged();
		expect(visible()).toEqual(['mont-blanc']);

		canvas.clientWidth = 800;
		viewChanged();
		expect(visible()).toEqual(['east', 'mont-blanc']);
	});

	it('names only the markers within the label distance', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set([MONT_BLANC, OLYMPUS]);
		await attached();
		const labelled = () =>
			markers
				.read()!
				.markers.filter((marker) => marker.labelShown)
				.map((marker) => marker.slug);
		expect(labelled()).toEqual([]);

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		viewChanged();

		expect(labelled()).toEqual(['mont-blanc']);
		const reading = markers.read()!.markers.find((marker) => marker.slug === 'mont-blanc')!;
		expect(reading.distanceMeters).toBeCloseTo(300_000 - MONT_BLANC.elevationMeters, -2);
		expect(reading.pointPixels).toBeLessThan(ATLAS_MARKER_STYLE.pointPixelSize);
	});
});

describe('AtlasMarkers label work', () => {
	const labelShown = (plate: cesium.Entity | undefined) => plate!.show;

	it('gives way to a surface opened while the view rests, and draws that change', async () => {
		let covering: ScreenBox[] = [];
		const { markers, camera, viewChanged, plate, requestRender } = setup(800, () => covering);
		markers.set([MONT_BLANC]);
		await attached();
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		viewChanged();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(true);

		covering = [{ left: 0, top: 0, right: 800, bottom: 600 }];
		markers.relayout();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(false);

		covering = [];
		markers.relayout();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(true);
		expect(requestRender).toHaveBeenCalledTimes(2);
	});

	describe('label opacity', () => {
		// The pair Cesium evaluates on the GPU holds one value at every distance, so what it draws is
		// what the pass chose, not Cesium's own curve.
		const opacityOf = (plate: cesium.Entity) => {
			const pair = plate.billboard!.translucencyByDistance!.getValue(NOW) as cesium.NearFarScalar;
			expect(pair.nearValue).toBe(pair.farValue);

			return pair.nearValue;
		};

		it('draws a label opaque up to its full distance and fades it evenly after', async () => {
			const { markers, camera, viewChanged, plate } = setup();
			markers.set([MONT_BLANC]);
			await attached();
			const { labelFullMeters, labelMaxMeters, labelMinAlpha } = ATLAS_MARKER_STYLE;
			const lookFrom = (rangeMeters: number) => {
				lookDown(
					camera,
					MONT_BLANC.latitude,
					MONT_BLANC.longitude,
					rangeMeters + MONT_BLANC.elevationMeters
				);
				viewChanged();
			};

			lookFrom(labelFullMeters - 1);
			expect(opacityOf(plate(MONT_BLANC.slug)!)).toBe(1);
			expect(markers.read()!.markers[0]!.labelOpacity).toBe(1);

			const ramp = labelMaxMeters - labelFullMeters;
			const drawn = [0.25, 0.5, 0.75].map((share) => {
				lookFrom(labelFullMeters + share * ramp);
				expect(labelShown(plate(MONT_BLANC.slug))).toBe(true);

				return opacityOf(plate(MONT_BLANC.slug)!);
			});

			expect(drawn).toEqual([0.75, 0.5, 0.25]);
			expect(Math.min(...drawn)).toBeGreaterThanOrEqual(labelMinAlpha);
		});

		it('gives a label that returns its opacity before it shows again', async () => {
			const { markers, camera, viewChanged, plate } = setup();
			markers.set([MONT_BLANC]);
			await attached();
			const { labelFullMeters, labelMaxMeters } = ATLAS_MARKER_STYLE;
			const lookFrom = (rangeMeters: number) => {
				lookDown(
					camera,
					MONT_BLANC.latitude,
					MONT_BLANC.longitude,
					rangeMeters + MONT_BLANC.elevationMeters
				);
				viewChanged();
			};

			lookFrom((labelFullMeters + labelMaxMeters) / 2);
			expect(opacityOf(plate(MONT_BLANC.slug)!)).toBe(0.5);
			lookFrom(labelMaxMeters + 10_000);
			expect(labelShown(plate(MONT_BLANC.slug))).toBe(false);

			lookFrom(300_000);
			expect(labelShown(plate(MONT_BLANC.slug))).toBe(true);
			expect(opacityOf(plate(MONT_BLANC.slug)!)).toBe(1);
		});

		it('writes the opacity only when its step changes', async () => {
			const { markers, camera, viewChanged, plate } = setup();
			markers.set([MONT_BLANC]);
			await attached();
			const { labelFullMeters, labelMaxMeters } = ATLAS_MARKER_STYLE;
			const range = labelFullMeters + 0.4 * (labelMaxMeters - labelFullMeters);
			lookDown(
				camera,
				MONT_BLANC.latitude,
				MONT_BLANC.longitude,
				range + MONT_BLANC.elevationMeters
			);
			viewChanged();
			const written = plate(MONT_BLANC.slug)!.billboard!.translucencyByDistance;

			lookDown(
				camera,
				MONT_BLANC.latitude,
				MONT_BLANC.longitude,
				range + 100 + MONT_BLANC.elevationMeters
			);
			viewChanged();

			expect(plate(MONT_BLANC.slug)!.billboard!.translucencyByDistance).toBe(written);
		});
	});

	it('switches no label on from the overview, where none could be read', async () => {
		const { markers, plate } = setup();

		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		expect(labelShown(plate(OLYMPUS.slug))).toBe(false);
		expect(labelShown(plate(ACONCAGUA.slug))).toBe(false);
	});

	it('switches a label on within its distance and off again beyond it', async () => {
		const { markers, camera, viewChanged, plate } = setup();
		markers.set([MONT_BLANC, OLYMPUS]);
		await attached();

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		viewChanged();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(true);
		expect(labelShown(plate(OLYMPUS.slug))).toBe(false);

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 2_000_000);
		viewChanged();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(false);
	});

	it('names a marker across the whole fade ramp and not beyond it', async () => {
		const { markers, camera, viewChanged, plate } = setup();
		markers.set([MONT_BLANC]);
		await attached();
		const { labelFullMeters, labelMaxMeters } = ATLAS_MARKER_STYLE;

		for (const range of [labelFullMeters - 1, (labelFullMeters + labelMaxMeters) / 2]) {
			lookDown(
				camera,
				MONT_BLANC.latitude,
				MONT_BLANC.longitude,
				range + MONT_BLANC.elevationMeters
			);
			viewChanged();
			expect(labelShown(plate(MONT_BLANC.slug))).toBe(true);
		}

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, labelMaxMeters + 10_000);
		viewChanged();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(false);
	});

	it('leaves a label too faint to read out of the layout and out of reach, the marker still pressable', async () => {
		const { markers, camera, viewChanged, plate } = setup();
		markers.set([MONT_BLANC]);
		await attached();
		const { labelFullMeters, labelMaxMeters, labelMinAlpha } = ATLAS_MARKER_STYLE;
		const readableMeters =
			labelFullMeters + (1 - labelMinAlpha) * (labelMaxMeters - labelFullMeters);
		const lookFrom = (rangeMeters: number) => {
			lookDown(
				camera,
				MONT_BLANC.latitude,
				MONT_BLANC.longitude,
				rangeMeters + MONT_BLANC.elevationMeters
			);
			viewChanged();
		};

		lookFrom(readableMeters - 5_000);
		expect(markers.targets.map((target) => target.slug)).toEqual([MONT_BLANC.slug]);
		expect(markers.targets[0]!.label).toBeDefined();

		lookFrom(readableMeters + 5_000);
		const reading = markers.read()!.markers[0]!;
		expect(reading).toMatchObject({ visible: true, labelShown: false, labelSuppressed: false });
		expect(reading.label).toBeUndefined();
		expect(markers.targets.map((target) => target.slug)).toEqual([MONT_BLANC.slug]);
		expect(markers.targets[0]!.label).toBeUndefined();
		expect(labelShown(plate(MONT_BLANC.slug))).toBe(false);
	});

	it('switches off the label of a marker that leaves the view, however close', async () => {
		const { markers, camera, canvas, viewChanged, plate } = setup();
		markers.set([MONT_BLANC]);
		await attached();
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		viewChanged();

		canvas.clientWidth = 0;
		viewChanged();

		expect(labelShown(plate(MONT_BLANC.slug))).toBe(false);
	});
});

describe('AtlasMarkers index updates', () => {
	it('keeps unchanged entities, edits changed ones and removes the ones that left', async () => {
		const { markers, entity, plate, layer } = setup();
		markers.set([OLYMPUS, ACONCAGUA, MONT_BLANC]);
		await attached();
		const kept = entity(OLYMPUS.slug);
		const edited = entity(MONT_BLANC.slug);

		const renamed = { ...MONT_BLANC, name: 'Monte Bianco', elevationMeters: 4805 };
		const added = { ...OLYMPUS, slug: 'mytikas', name: 'Mytikas' };
		markers.set([OLYMPUS, renamed, added]);
		await attached();

		expect(
			layer()!
				.entities.values.map((value) => value.id)
				.filter((id) => !id.endsWith(' name'))
				.sort()
		).toEqual(['mont-blanc', 'mount-olympus', 'mytikas']);
		expect(plate(ACONCAGUA.slug)).toBeUndefined();
		expect(entity(OLYMPUS.slug)).toBe(kept);
		expect(entity(MONT_BLANC.slug)).toBe(edited);
		expect(plate(MONT_BLANC.slug)!.position!.getValue(NOW)).toEqual(
			edited!.position!.getValue(NOW)
		);
		expect(edited!.position!.getValue(NOW)).toEqual(
			Cartesian3.fromDegrees(MONT_BLANC.longitude, MONT_BLANC.latitude, 4805)
		);
		expect(entity(ACONCAGUA.slug)).toBeUndefined();
		expect(markers.read()!.entities).toBe(3);
	});

	it('ends the emphasis of a marker that leaves, and draws it again on the same layer when it returns', async () => {
		const { markers, entity, viewer } = setup();
		markers.set([OLYMPUS, ACONCAGUA, MONT_BLANC]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		markers.highlight(ACONCAGUA.slug);

		markers.set([MONT_BLANC]);
		await attached();

		expect(markers.read()).toMatchObject({ entities: 1, layers: 1 });
		expect(markers.read()!.hovered).toBeUndefined();
		expect(markers.read()!.highlighted).toBeUndefined();
		expect(markers.read()!.markers.map(({ slug }) => slug)).toEqual([MONT_BLANC.slug]);

		markers.set([OLYMPUS, ACONCAGUA, MONT_BLANC]);
		await attached();

		expect(markers.read()).toMatchObject({ entities: 3, layers: 1 });
		expect(entity(OLYMPUS.slug)).toBeDefined();
		expect(viewer.dataSources.length).toBe(1);
	});

	it('works out the visibility of new markers before they are drawn', async () => {
		const { markers, entity } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		expect(entity(ACONCAGUA.slug)!.show).toBe(false);
		expect(entity(OLYMPUS.slug)!.show).toBe(true);
	});

	it('empties the layer for an empty index without detaching it', async () => {
		const { markers, viewer } = setup();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		markers.set([]);
		await attached();

		expect(markers.read()).toMatchObject({ shown: true, layers: 1, entities: 0 });
		expect(viewer.dataSources.length).toBe(1);
	});

	it('keeps one listener across updates', async () => {
		const { markers, listen, listeners } = setup();

		markers.set([OLYMPUS]);
		await attached();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();
		markers.set([ACONCAGUA]);
		await attached();

		expect(listen).toHaveBeenCalledOnce();
		expect(listeners.size).toBe(1);
	});
});

describe('AtlasMarkers lifecycle', () => {
	it('hides the layer and stops following the camera when the markers are taken away', async () => {
		const { markers, layer, listeners, visible } = setup();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		markers.set(undefined);

		expect(layer()!.show).toBe(false);
		expect(listeners.size).toBe(0);
		expect(visible()).toEqual([]);
		expect(markers.read()).toMatchObject({ shown: false, layers: 1, entities: 2 });
	});

	it('comes back on the same layer, with fresh visibility, when markers are set again', async () => {
		const { markers, camera, layer, listeners, visible } = setup();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();
		const first = layer();
		markers.set(undefined);

		lookDown(camera, -20, -60, 11_000_000);
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		expect(layer()).toBe(first);
		expect(layer()!.show).toBe(true);
		expect(listeners.size).toBe(1);
		expect(visible()).toEqual(['aconcagua']);
		expect(markers.read()!.layers).toBe(1);
	});

	it('removes its data source and its listener on release, once', async () => {
		const { markers, viewer, listeners } = setup();
		markers.set([OLYMPUS]);
		await attached();
		const remove = vi.spyOn(viewer.dataSources, 'remove');

		markers.release();
		markers.release();

		expect(viewer.dataSources.length).toBe(0);
		expect(remove).toHaveBeenCalledOnce();
		expect(listeners.size).toBe(0);
	});

	it('still removes a data source released before the collection took it', async () => {
		const { markers, viewer } = setup();

		markers.set([OLYMPUS]);
		markers.release();
		await attached();

		expect(viewer.dataSources.length).toBe(0);
	});

	it('ignores markers set after release', async () => {
		const { markers, viewer, listen } = setup();
		markers.release();

		markers.set([OLYMPUS]);
		await attached();

		expect(viewer.dataSources.length).toBe(0);
		expect(listen).not.toHaveBeenCalled();
	});

	it('releases quietly once the viewer is gone', async () => {
		const { markers, viewer, destroyViewer, listeners } = setup();
		markers.set([OLYMPUS]);
		await attached();
		const remove = vi.spyOn(viewer.dataSources, 'remove');
		destroyViewer();

		markers.release();

		expect(remove).not.toHaveBeenCalled();
		expect(listeners.size).toBe(0);
		expect(markers.read()).toBeUndefined();
	});
});

describe('AtlasMarkers close summits', () => {
	const PAIR = [FITZ_ROY, CERRO_TORRE];
	const MIDPOINT = {
		latitude: (FITZ_ROY.latitude + CERRO_TORRE.latitude) / 2,
		longitude: (FITZ_ROY.longitude + CERRO_TORRE.longitude) / 2
	};
	const reading = (markers: AtlasMarkers, slug: string) =>
		markers.read()!.markers.find((marker) => marker.slug === slug)!;

	it('keeps one independent entity per summit, at its own position', async () => {
		const { markers, entity } = setup();

		markers.set(PAIR);
		await attached();

		expect(entity(FITZ_ROY.slug)).not.toBe(entity(CERRO_TORRE.slug));
		for (const marker of PAIR) {
			expect(entity(marker.slug)!.position!.getValue(NOW)).toEqual(
				Cartesian3.fromDegrees(marker.longitude, marker.latitude, marker.elevationMeters)
			);
		}
	});

	it('names only the higher summit while their labels would overlap, and draws both points', async () => {
		const { markers, camera, viewChanged, plate } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 150_000);
		viewChanged();

		const [torre, roy] = [reading(markers, 'cerro-torre'), reading(markers, 'fitz-roy')];
		expect([torre.visible, roy.visible]).toEqual([true, true]);
		expect([roy.labelShown, torre.labelShown]).toEqual([true, false]);
		expect(torre.labelSuppressed).toBe(true);
		expect(plate('cerro-torre')!.show).toBe(false);
		expect(
			Math.hypot(roy.window!.x - torre.window!.x, roy.window!.y - torre.window!.y)
		).toBeGreaterThan(ATLAS_MARKER_STYLE.pointPixelSize);
		expect(markers.targets.map((target) => target.slug).sort()).toEqual([
			'cerro-torre',
			'fitz-roy'
		]);
	});

	it('names both once the camera is close enough for their plates to clear each other', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 30_000);
		viewChanged();

		const [torre, roy] = [reading(markers, 'cerro-torre'), reading(markers, 'fitz-roy')];
		expect([torre.labelShown, roy.labelShown]).toEqual([true, true]);
		expect(boxesOverlap(torre.label!, roy.label!)).toBe(false);
	});

	it('still draws both points when they merge on screen, with one name', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 1_100_000);
		viewChanged();

		const [torre, roy] = [reading(markers, 'cerro-torre'), reading(markers, 'fitz-roy')];
		expect([torre.visible, roy.visible]).toEqual([true, true]);
		expect([roy.labelShown, torre.labelShown]).toEqual([true, false]);
		expect(
			Math.hypot(roy.window!.x - torre.window!.x, roy.window!.y - torre.window!.y)
		).toBeLessThan(ATLAS_MARKER_STYLE.pointPixelSize);
	});

	it('judges each summit on its own: one leaving the view does not take the other with it', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, FITZ_ROY.latitude, FITZ_ROY.longitude, 8_000);
		viewChanged();

		expect(reading(markers, 'fitz-roy').visible).toBe(true);
		expect(reading(markers, 'cerro-torre').visible).toBe(false);
		expect(markers.read()!.entities).toBe(2);
	});
});

describe('AtlasMarkers hit targets', () => {
	const PAIR = [FITZ_ROY, CERRO_TORRE];
	const MIDPOINT = {
		latitude: (FITZ_ROY.latitude + CERRO_TORRE.latitude) / 2,
		longitude: (FITZ_ROY.longitude + CERRO_TORRE.longitude) / 2
	};
	const at = (markers: AtlasMarkers, slug: string) =>
		markers.targets.find((target) => target.slug === slug)!;
	const hitSlugs = (hit: ReturnType<typeof resolveMarkerHit>) =>
		hit.kind === 'mountain'
			? [hit.mountain.slug]
			: hit.kind === 'choice'
				? hit.mountains.map((mountain) => mountain.slug)
				: [];

	it('lists exactly the visible markers, where the reading places them', async () => {
		const { markers } = setup();
		markers.set([OLYMPUS, MONT_BLANC, ACONCAGUA]);
		await attached();

		const reading = markers.read()!;
		const visible = reading.markers.filter((marker) => marker.visible);
		expect(markers.targets.map((target) => target.slug).sort()).toEqual(
			visible.map((marker) => marker.slug).sort()
		);
		for (const marker of visible) {
			expect(at(markers, marker.slug)).toMatchObject(marker.window!);
		}
		expect(markers.targets.some((target) => target.slug === ACONCAGUA.slug)).toBe(false);
	});

	it('never hits a marker behind the horizon, even pressed where it would project', async () => {
		const { markers, project } = setup();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();

		const ghost = project(
			Cartesian3.fromDegrees(ACONCAGUA.longitude, ACONCAGUA.latitude, ACONCAGUA.elevationMeters),
			new Cartesian2()
		)!;

		expect(resolveMarkerHit(markers.targets, ghost, 'coarse').kind).toBe('none');
	});

	it('never hits a marker outside the canvas, even pressed at the canvas edge nearest it', async () => {
		const { markers, camera, canvas, viewChanged } = setup();
		markers.set([MONT_BLANC]);
		await attached();

		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude - 2, 200_000);
		viewChanged();

		expect(markers.read()!.markers[0]!.visible).toBe(false);
		expect(
			resolveMarkerHit(markers.targets, { x: canvas.clientWidth, y: 300 }, 'coarse').kind
		).toBe('none');
	});

	it('lists nothing while the layer is hidden, and tells the picker', async () => {
		const { markers, refreshed } = setup();
		markers.set([OLYMPUS]);
		await attached();
		expect(markers.targets).toHaveLength(1);
		refreshed.mockClear();

		markers.set(undefined);

		expect(markers.targets).toEqual([]);
		expect(refreshed).toHaveBeenCalledOnce();
	});

	it('tells the picker after every visibility pass', async () => {
		const { markers, refreshed, viewChanged } = setup();
		markers.set([OLYMPUS]);
		refreshed.mockClear();

		viewChanged();
		viewChanged();

		expect(refreshed).toHaveBeenCalledTimes(2);
	});

	it('asks which of Fitz Roy and Cerro Torre was meant while their dots merge', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 1_100_000);
		viewChanged();

		const roy = at(markers, 'fitz-roy');
		expect(hitSlugs(resolveMarkerHit(markers.targets, roy, 'fine'))).toEqual([
			'fitz-roy',
			'cerro-torre'
		]);
	});

	it('opens Cerro Torre from its dot though its label gave way to Fitz Roy', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 150_000);
		viewChanged();

		const torre = at(markers, 'cerro-torre');
		expect(torre.label).toBeUndefined();
		expect(hitSlugs(resolveMarkerHit(markers.targets, torre, 'fine'))).toEqual(['cerro-torre']);
		expect(hitSlugs(resolveMarkerHit(markers.targets, torre, 'coarse'))).toEqual(['cerro-torre']);

		const roy = at(markers, 'fitz-roy');
		const between = { x: (roy.x + torre.x) / 2, y: (roy.y + torre.y) / 2 };
		expect(resolveMarkerHit(markers.targets, between, 'coarse').kind).toBe('choice');
	});

	it('opens each of the pair, by dot or by name, once the camera is near', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 30_000);
		viewChanged();

		for (const slug of ['fitz-roy', 'cerro-torre']) {
			const target = at(markers, slug);
			const label = target.label!;
			const onName = { x: (label.left + label.right) / 2, y: (label.top + label.bottom) / 2 };
			expect(hitSlugs(resolveMarkerHit(markers.targets, target, 'coarse'))).toEqual([slug]);
			expect(hitSlugs(resolveMarkerHit(markers.targets, onName, 'coarse'))).toEqual([slug]);
		}
	});

	it('separates Mont Blanc and the Matterhorn by more than a finger once regional', async () => {
		const MATTERHORN: AtlasMarker = {
			slug: 'matterhorn',
			name: 'Matterhorn',
			latitude: 45.9764263,
			longitude: 7.6586024,
			elevationMeters: 4478
		};
		const { markers, camera, viewChanged } = setup();
		markers.set([MONT_BLANC, MATTERHORN]);
		await attached();

		lookDown(camera, 45.9, 7.25, 600_000);
		viewChanged();

		const [blanc, matterhorn] = [at(markers, 'mont-blanc'), at(markers, 'matterhorn')];
		expect(Math.hypot(blanc.x - matterhorn.x, blanc.y - matterhorn.y)).toBeGreaterThan(
			MARKER_HIT.coarse.radiusPixels
		);
		expect(hitSlugs(resolveMarkerHit(markers.targets, matterhorn, 'coarse'))).toEqual([
			'matterhorn'
		]);
	});
});

describe('AtlasMarkers label declutter', () => {
	const PAIR = [FITZ_ROY, CERRO_TORRE];
	const MIDPOINT = {
		latitude: (FITZ_ROY.latitude + CERRO_TORRE.latitude) / 2,
		longitude: (FITZ_ROY.longitude + CERRO_TORRE.longitude) / 2
	};
	const torreNamed = (markers: AtlasMarkers) =>
		markers.read()!.markers.find((marker) => marker.slug === 'cerro-torre')!.labelShown;

	it('never leaves two shown plates overlapping as the camera descends', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();

		for (let height = 1_500_000; height >= 10_000; height *= 0.85) {
			lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, height);
			viewChanged();
			const plates = markers
				.read()!
				.markers.filter((marker) => marker.labelShown)
				.map((marker) => marker.label!);
			if (plates.length === 2) {
				expect(boxesOverlap(plates[0]!, plates[1]!), `at ${Math.round(height)} m`).toBe(false);
			}
		}
	});

	it('holds its choice inside the return band, so small camera moves never blink a name', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();
		const look = (height: number) => {
			lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, height);
			viewChanged();
			return torreNamed(markers);
		};

		let appears = 200_000;
		while (!look(appears)) {
			appears *= 0.995;
		}
		let disappears = appears;
		while (look(disappears)) {
			disappears *= 1.005;
		}
		expect(disappears).toBeGreaterThan(appears * 1.05);

		// Back and forth inside the band, it keeps whatever it last had.
		const band = [appears * 1.01, disappears * 0.99, appears * 1.02, disappears * 0.98];
		look(appears);
		for (const height of band) {
			expect(look(height)).toBe(true);
		}
		look(disappears);
		for (const height of band) {
			expect(look(height)).toBe(false);
		}
	});

	it('hides the plate of a suppressed label', async () => {
		const { markers, camera, viewChanged, plate } = setup();
		markers.set(PAIR);
		await attached();

		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 150_000);
		viewChanged();

		expect(plate('fitz-roy')!.show).toBe(true);
		expect(plate('cerro-torre')!.show).toBe(false);
	});

	it('restores a suppressed label once its neighbour leaves the view', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set(PAIR);
		await attached();
		lookDown(camera, MIDPOINT.latitude, MIDPOINT.longitude, 150_000);
		viewChanged();
		expect(torreNamed(markers)).toBe(false);

		lookDown(camera, CERRO_TORRE.latitude, CERRO_TORRE.longitude - 0.25, 30_000);
		viewChanged();

		const reading = markers.read()!.markers;
		expect(reading.find((marker) => marker.slug === 'fitz-roy')!.visible).toBe(false);
		expect(torreNamed(markers)).toBe(true);
	});

	it('caps the labels named in one view', async () => {
		const { markers, camera, viewChanged } = setup();
		const crowd: AtlasMarker[] = Array.from({ length: LABEL_DECLUTTER.maxLabels + 20 }, (_, i) => ({
			slug: `peak-${i}`,
			name: 'P',
			latitude: 45 + Math.floor(i / 10) * 0.6,
			longitude: 6 + (i % 10) * 0.9,
			elevationMeters: 3000 + i
		}));
		markers.set(crowd);
		await attached();

		lookDown(camera, 47, 10, 900_000);
		viewChanged();

		const named = markers.read()!.markers.filter((marker) => marker.labelShown);
		expect(named.length).toBeLessThanOrEqual(LABEL_DECLUTTER.maxLabels);
		expect(markers.targets.length).toBeGreaterThan(LABEL_DECLUTTER.maxLabels);
	});
});

const MATTERHORN: AtlasMarker = {
	slug: 'matterhorn',
	name: 'Matterhorn',
	latitude: 45.9763,
	longitude: 7.6586,
	elevationMeters: 4478
};

describe('AtlasMarkers emphasis', () => {
	const imageOf = (entity: cesium.Entity | undefined) =>
		entity!.billboard!.image!.getValue(NOW) as string;

	it('swaps one marker to the emphasized dot and returns the previous one to rest', async () => {
		const { markers, entity } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();

		markers.emphasize(OLYMPUS.slug);
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:emphasized@1');
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:rest@1');
		expect(markers.read()!.hovered).toBe(OLYMPUS.slug);

		markers.emphasize(MONT_BLANC.slug);
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:rest@1');
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:emphasized@1');

		markers.emphasize(undefined);
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:rest@1');
		expect(markers.read()!.hovered).toBeUndefined();
	});

	it('reuses the two dot images however many markers are emphasized', async () => {
		const { markers, sprites } = setup();
		markers.set([OLYMPUS, MONT_BLANC, MATTERHORN]);
		await attached();

		for (const marker of [OLYMPUS, MONT_BLANC, MATTERHORN, OLYMPUS]) {
			markers.emphasize(marker.slug);
		}

		const images = new Set(sprites.dot.mock.results.map((result) => result.value.image));
		expect(images).toEqual(new Set(['dot:rest@1', 'dot:emphasized@1']));
	});

	it('keeps the place of the emphasized marker and creates no entity for it', async () => {
		const { markers, entity, layer } = setup();
		markers.set([OLYMPUS]);
		await attached();
		const before = entity(OLYMPUS.slug)!.position!.getValue(NOW);

		markers.emphasize(OLYMPUS.slug);
		await attached();

		expect(entity(OLYMPUS.slug)!.position!.getValue(NOW)).toEqual(before);
		expect(entity(OLYMPUS.slug)!.billboard!.heightReference!.getValue(NOW)).toBe(
			cesium.HeightReference.NONE
		);
		expect(markers.read()).toMatchObject({ entities: 1 });
		expect(layer()!.entities.values.filter((e) => e.id !== 'atlas-preview')).toHaveLength(2);
	});

	it('drops the emphasis when the layer is hidden', async () => {
		const { markers, entity } = setup();
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		markers.highlight(OLYMPUS.slug);

		markers.set(undefined);

		expect(markers.read()).toMatchObject({ shown: false });
		expect(markers.read()!.hovered).toBeUndefined();
		expect(markers.read()!.highlighted).toBeUndefined();
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:rest@1');
		expect(entity('atlas-preview')!.show).toBe(false);
	});

	it('ignores a slug it does not draw', async () => {
		const { markers } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.emphasize('unknown');
		markers.highlight('unknown');

		expect(markers.read()!.hovered).toBeUndefined();
		expect(markers.read()!.highlighted).toBeUndefined();
	});

	it('forgets an emphasized marker that leaves the catalog', async () => {
		const { markers, entity } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		markers.highlight(OLYMPUS.slug);
		await attached();

		markers.set([MONT_BLANC]);

		expect(markers.read()!.highlighted).toBeUndefined();
		expect(entity('atlas-preview')!.show).toBe(false);
	});
});

describe('AtlasMarkers list highlight', () => {
	const imageOf = (entity: cesium.Entity | undefined) =>
		entity!.billboard!.image!.getValue(NOW) as string;

	it('emphasizes a marker the way the pointer does, and clears it', async () => {
		const { markers, entity } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();

		markers.highlight(MONT_BLANC.slug);
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:emphasized@1');
		expect(markers.read()).toMatchObject({ highlighted: MONT_BLANC.slug });

		markers.highlight(OLYMPUS.slug);
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:rest@1');
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:emphasized@1');

		markers.highlight(undefined);
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:rest@1');
	});

	it('is not cleared by the picker, which clears its own pointer emphasis after every pass', async () => {
		const { markers, entity, viewChanged } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		markers.highlight(MONT_BLANC.slug);

		markers.emphasize(undefined);
		viewChanged();

		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:emphasized@1');
		expect(markers.read()).toMatchObject({ highlighted: MONT_BLANC.slug });
	});

	it('yields to the pointer while it rests on a marker, then returns to the row', async () => {
		const { markers, entity } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		markers.highlight(MONT_BLANC.slug);

		markers.emphasize(OLYMPUS.slug);
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:emphasized@1');
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:rest@1');

		markers.emphasize(undefined);
		expect(imageOf(entity(MONT_BLANC.slug))).toBe('dot:emphasized@1');
		expect(imageOf(entity(OLYMPUS.slug))).toBe('dot:rest@1');
	});

	it('never moves the camera, and shows nothing for a marker on the far side of the globe', async () => {
		const { markers, camera, viewChanged, entity } = setup();
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();
		const before = { ...camera.positionWC };

		markers.highlight(ACONCAGUA.slug);
		await attached();

		expect({ ...camera.positionWC }).toEqual(before);
		expect(markers.read()!.highlighted).toBe(ACONCAGUA.slug);
		expect(markers.read()!.preview).toBeUndefined();
		expect(entity(ACONCAGUA.slug)!.show).toBe(false);
		expect(entity('atlas-preview')!.show).toBe(false);

		lookDown(camera, ACONCAGUA.latitude, ACONCAGUA.longitude, 11_000_000);
		viewChanged();

		expect(markers.read()!.preview?.slug).toBe(ACONCAGUA.slug);
	});
});

describe('AtlasMarkers preview', () => {
	const previewEntity = (entity: (slug: string) => cesium.Entity | undefined) =>
		entity('atlas-preview')!;

	it('names the emphasized marker with the summit pill, above its dot and inside the canvas', async () => {
		const { markers, entity, sprites } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.emphasize(OLYMPUS.slug);
		await attached();

		const reading = markers.read()!;
		const at = reading.markers[0]!.window!;
		const { box } = reading.preview!;
		expect(sprites.pill).toHaveBeenCalledWith('Mount Olympus', '2,918 m', 1, expect.any(Number));
		expect(box.right - box.left).toBeCloseTo(
			PILL_WIDTH - 2 * SUMMIT_MARKER_STYLE.pill.shadow.blur,
			5
		);
		expect(box.bottom - box.top).toBeCloseTo(SUMMIT_MARKER_STYLE.pill.height, 5);
		expect(box.bottom).toBeLessThan(at.y);
		expect((box.left + box.right) / 2).toBeCloseTo(at.x, 5);
		expect(box.left).toBeGreaterThanOrEqual(0);
		expect(box.top).toBeGreaterThanOrEqual(0);

		const pill = previewEntity(entity);
		expect(pill.show).toBe(true);
		expect(pill.billboard!.image!.getValue(NOW)).toBe('pill:Mount Olympus:2,918 m');
		expect(pill.billboard!.disableDepthTestDistance!.getValue(NOW)).toBe(Number.POSITIVE_INFINITY);
		const offset = pill.billboard!.pixelOffset!.getValue(NOW) as cesium.Cartesian2;
		expect(offset.y).toBeCloseTo(box.bottom - at.y + PILL_INSET, 5);
	});

	it('shows at any distance, though ordinary labels do not show from here', async () => {
		const { markers } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.emphasize(OLYMPUS.slug);
		await attached();

		const [reading] = markers.read()!.markers;
		expect(reading!.distanceMeters).toBeGreaterThan(ATLAS_MARKER_STYLE.labelMaxMeters);
		expect(reading!.labelShown).toBe(false);
		expect(markers.read()!.preview?.slug).toBe(OLYMPUS.slug);
	});

	it('goes with the emphasis, keeping one entity for every preview', async () => {
		const { markers, layer, entity } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();

		for (const slug of [OLYMPUS.slug, MONT_BLANC.slug, OLYMPUS.slug]) {
			markers.emphasize(slug);
			await attached();
			expect(markers.read()!.preview?.slug).toBe(slug);
		}
		markers.emphasize(undefined);

		expect(markers.read()!.preview).toBeUndefined();
		expect(previewEntity(entity).show).toBe(false);
		expect(layer()!.entities.values.filter((e) => e.id === 'atlas-preview')).toHaveLength(1);
		expect(layer()!.entities.values).toHaveLength(5);
	});

	it('drops a pill that finishes drawing after another marker was asked for', async () => {
		const { markers, entity, sprites } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		sprites.holdPills();

		markers.emphasize(OLYMPUS.slug);
		markers.emphasize(MONT_BLANC.slug);
		sprites.releasePills();
		await attached();

		expect(markers.read()!.preview?.slug).toBe(MONT_BLANC.slug);
		expect(previewEntity(entity).billboard!.image!.getValue(NOW)).toBe('pill:Mont Blanc:4,806 m');
	});

	it('shows nothing, and does not fail, when the pill cannot be drawn', async () => {
		const { markers, sprites } = setup();
		markers.set([OLYMPUS]);
		await attached();
		sprites.pill.mockRejectedValueOnce(new Error('no 2d context'));

		markers.emphasize(OLYMPUS.slug);
		await attached();

		expect(markers.read()!.preview).toBeUndefined();
		expect(markers.read()!.hovered).toBe(OLYMPUS.slug);
	});

	it('slides inside the canvas and clear of the control columns beside the edge', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set([MONT_BLANC]);
		await attached();
		lookDown(camera, MONT_BLANC.latitude, MONT_BLANC.longitude + 8.4, 900_000);
		viewChanged();
		const at = markers.read()!.markers[0]!.window!;
		expect(at.x).toBeLessThan(40);

		markers.emphasize(MONT_BLANC.slug);
		await attached();

		const { box } = markers.read()!.preview!;
		expect(box.left).toBeGreaterThanOrEqual(CONTROL_GUTTER_REM * 16);
		expect(box.right).toBeLessThanOrEqual(800);
	});

	it('names the marker once: its ordinary label gives way, and no other label overlaps the pill', async () => {
		const { markers, camera, viewChanged } = setup();
		markers.set([MONT_BLANC, MATTERHORN]);
		await attached();
		lookDown(camera, 46, 7.2, 900_000);
		viewChanged();
		const named = (slug: string) =>
			markers.read()!.markers.find((reading) => reading.slug === slug)!;
		expect(named(MONT_BLANC.slug).labelShown).toBe(true);

		markers.emphasize(MONT_BLANC.slug);
		await attached();

		const { box } = markers.read()!.preview!;
		expect(named(MONT_BLANC.slug).labelShown).toBe(false);
		for (const reading of markers.read()!.markers) {
			if (reading.label) {
				expect(boxesOverlap(reading.label, box), `${reading.slug} label`).toBe(false);
			}
		}
		expect(named(MATTERHORN.slug).visible).toBe(true);
	});

	it('leaves no listener, entity or timer behind after release', async () => {
		const { markers, viewer, listeners } = setup();
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		await attached();

		markers.release();
		await attached();

		expect(listeners.size).toBe(0);
		expect(viewer.dataSources.length).toBe(0);
		expect(() => markers.highlight(OLYMPUS.slug)).not.toThrow();
	});
});

describe('AtlasMarkers unit system', () => {
	const preview = (entity: (slug: string) => cesium.Entity | undefined) => entity('atlas-preview')!;
	const previewImage = (entity: (slug: string) => cesium.Entity | undefined) =>
		preview(entity).billboard!.image!.getValue(NOW);

	// Every pill the sprites are asked for stays pending until the test settles it.
	function manualPills(sprites: ReturnType<typeof fakeSprites>) {
		const pending: { name: string; elevation: string; settle(width?: number): void }[] = [];
		sprites.pill.mockImplementation(
			(name: string, elevation: string) =>
				new Promise((resolve) =>
					pending.push({
						name,
						elevation,
						settle: (width = PILL_WIDTH) =>
							resolve({
								image: `pill:${name}:${elevation}`,
								width,
								height: PILL_HEIGHT,
								bottomInset: PILL_INSET
							})
					})
				)
		);

		return pending;
	}

	it('words the pill in meters until told otherwise', async () => {
		const { markers, sprites } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.emphasize(OLYMPUS.slug);

		expect(sprites.pill).toHaveBeenCalledWith('Mount Olympus', '2,918 m', 1, expect.any(Number));
	});

	it('words the pill of a marker emphasized later in the unit already set', async () => {
		const { markers, sprites } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.setUnitSystem('imperial');
		expect(sprites.pill).not.toHaveBeenCalled();
		markers.emphasize(OLYMPUS.slug);

		expect(sprites.pill).toHaveBeenCalledWith('Mount Olympus', '9,573 ft', 1, expect.any(Number));
	});

	it('keeps the unit when the layer is hidden and shown again', async () => {
		const { markers, sprites } = setup();
		markers.set([OLYMPUS]);
		markers.setUnitSystem('imperial');
		markers.set(undefined);
		markers.set([OLYMPUS]);
		await attached();

		markers.emphasize(OLYMPUS.slug);

		expect(sprites.pill).toHaveBeenCalledWith('Mount Olympus', '9,573 ft', 1, expect.any(Number));
	});

	it('redraws a visible preview in place when the unit changes', async () => {
		const { markers, entity, layer, sprites } = setup();
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		await attached();
		const pill = preview(entity);
		const dot = entity(OLYMPUS.slug)!;
		const before = markers.read()!;
		const targets = markers.targets.map((target) => ({ ...target }));
		const dots = sprites.dot.mock.calls.length;

		markers.setUnitSystem('imperial');
		await attached();

		expect(sprites.pill).toHaveBeenLastCalledWith(
			'Mount Olympus',
			'9,573 ft',
			1,
			expect.any(Number)
		);
		expect(previewImage(entity)).toBe('pill:Mount Olympus:9,573 ft');
		expect(preview(entity)).toBe(pill);
		expect(pill.show).toBe(true);
		expect(entity(OLYMPUS.slug)).toBe(dot);
		expect(layer()!.entities.values).toHaveLength(5);
		expect(sprites.dot.mock.calls).toHaveLength(dots);

		const after = markers.read()!;
		expect(after.preview?.slug).toBe(OLYMPUS.slug);
		expect(after.entities).toBe(before.entities);
		expect(after.layers).toBe(before.layers);
		expect(after.markers.map(({ slug, visible, window }) => ({ slug, visible, window }))).toEqual(
			before.markers.map(({ slug, visible, window }) => ({ slug, visible, window }))
		);
		expect(markers.targets.map((target) => ({ ...target }))).toEqual(targets);
	});

	it('keeps the old pill on stage until the new one is drawn', async () => {
		const { markers, entity, sprites } = setup();
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		await attached();
		sprites.holdPills();

		markers.setUnitSystem('imperial');
		await attached();

		expect(preview(entity).show).toBe(true);
		expect(previewImage(entity)).toBe('pill:Mount Olympus:2,918 m');
		expect(markers.read()!.preview?.slug).toBe(OLYMPUS.slug);

		sprites.releasePills();
		await attached();
		expect(previewImage(entity)).toBe('pill:Mount Olympus:9,573 ft');
	});

	it('places the redrawn pill by its new width', async () => {
		const { markers, sprites } = setup();
		const pending = manualPills(sprites);
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		pending[0]!.settle(160);
		await attached();
		const narrow = markers.read()!.preview!.box;

		markers.setUnitSystem('imperial');
		pending[1]!.settle(200);
		await attached();

		const wide = markers.read()!.preview!.box;
		expect(wide.right - wide.left).toBeCloseTo(narrow.right - narrow.left + 40, 5);
		expect((wide.left + wide.right) / 2).toBeCloseTo((narrow.left + narrow.right) / 2, 5);
	});

	it('discards a pill drawn for a previous unit, whatever order they finish in', async () => {
		const { markers, entity, sprites } = setup();
		const pending = manualPills(sprites);
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		pending[0]!.settle();
		await attached();

		markers.setUnitSystem('imperial');
		markers.setUnitSystem('metric');
		expect(pending.map((request) => request.elevation)).toEqual(['2,918 m', '9,573 ft', '2,918 m']);

		pending[2]!.settle();
		await attached();
		pending[1]!.settle();
		await attached();

		expect(previewImage(entity)).toBe('pill:Mount Olympus:2,918 m');
	});

	it('drops a pill for a previous unit that finishes before the current one', async () => {
		const { markers, entity, sprites } = setup();
		const pending = manualPills(sprites);
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		pending[0]!.settle();
		await attached();

		markers.setUnitSystem('imperial');
		markers.setUnitSystem('metric');
		pending[1]!.settle();
		await attached();
		expect(previewImage(entity)).toBe('pill:Mount Olympus:2,918 m');

		pending[2]!.settle();
		await attached();
		expect(previewImage(entity)).toBe('pill:Mount Olympus:2,918 m');
		expect(markers.read()!.preview?.slug).toBe(OLYMPUS.slug);
	});

	it('replaces a first pill still being drawn when the unit changes under it', async () => {
		const { markers, entity, sprites } = setup();
		const pending = manualPills(sprites);
		markers.set([OLYMPUS]);
		await attached();

		markers.emphasize(OLYMPUS.slug);
		markers.setUnitSystem('imperial');
		pending[0]!.settle();
		await attached();
		expect(markers.read()!.preview).toBeUndefined();

		pending[1]!.settle();
		await attached();
		expect(previewImage(entity)).toBe('pill:Mount Olympus:9,573 ft');
		expect(markers.read()!.preview?.slug).toBe(OLYMPUS.slug);
	});

	it('words the pill of the next marker in the new unit, never one for the old', async () => {
		const { markers, entity, sprites } = setup();
		const pending = manualPills(sprites);
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		pending[0]!.settle();
		await attached();

		markers.setUnitSystem('imperial');
		markers.emphasize(MONT_BLANC.slug);
		pending[1]!.settle();
		await attached();
		pending[2]!.settle();
		await attached();

		expect(pending[2]).toMatchObject({ name: 'Mont Blanc', elevation: '15,768 ft' });
		expect(previewImage(entity)).toBe('pill:Mont Blanc:15,768 ft');
	});

	it('draws nothing for a unit change while no marker is emphasized', async () => {
		const { markers, sprites, layer } = setup();
		markers.set([OLYMPUS]);
		await attached();

		markers.setUnitSystem('imperial');
		markers.setUnitSystem('metric');
		await attached();

		expect(sprites.pill).not.toHaveBeenCalled();
		expect(layer()!.entities.getById('atlas-preview')).toBeUndefined();
		expect(markers.read()!.preview).toBeUndefined();
	});

	it('is idempotent: the same unit asks for nothing', async () => {
		const { markers, sprites } = setup();
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		await attached();

		markers.setUnitSystem('metric');
		markers.setUnitSystem('imperial');
		markers.setUnitSystem('imperial');

		expect(sprites.pill).toHaveBeenCalledTimes(2);
	});

	it('keeps hover, list highlight and hit testing through a unit change', async () => {
		const { markers, sprites } = setup();
		const pending = manualPills(sprites);
		markers.set([OLYMPUS, MONT_BLANC]);
		await attached();
		markers.highlight(OLYMPUS.slug);
		markers.emphasize(MONT_BLANC.slug);
		pending.forEach((request) => request.settle());
		await attached();
		const targets = markers.targets.map(({ slug, x, y }) => ({ slug, x, y }));
		expect(targets.length).toBeGreaterThan(0);

		markers.setUnitSystem('imperial');
		pending.slice(2).forEach((request) => request.settle());
		await attached();

		const reading = markers.read()!;
		expect(reading.hovered).toBe(MONT_BLANC.slug);
		expect(reading.highlighted).toBe(OLYMPUS.slug);
		expect(reading.preview?.slug).toBe(MONT_BLANC.slug);
		expect(markers.targets.map(({ slug, x, y }) => ({ slug, x, y }))).toEqual(targets);
		const point = markers.targets.find((target) => target.slug === MONT_BLANC.slug)!;
		const hit = resolveMarkerHit(markers.targets, { x: point.x, y: point.y }, 'fine');
		expect(hit.kind === 'mountain' && hit.mountain.slug).toBe(MONT_BLANC.slug);
	});

	it('does nothing once released or when the viewer is gone', async () => {
		const { markers, sprites, destroyViewer } = setup();
		markers.set([OLYMPUS]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		await attached();

		destroyViewer();
		expect(() => markers.setUnitSystem('imperial')).not.toThrow();
		markers.release();
		expect(() => markers.setUnitSystem('metric')).not.toThrow();

		expect(sprites.pill).toHaveBeenCalledTimes(1);
	});
});

describe('AtlasMarkers refresh listener', () => {
	// What the picker does on every pass: hit test the markers the pass just listed, at a mouse that
	// has not moved, and emphasize whatever it rests on.
	function pointerAt(
		markers: AtlasMarkers,
		refreshed: ReturnType<typeof vi.fn>,
		pointer: { x: number; y: number }
	) {
		refreshed.mockImplementation(() => {
			const hit = resolveMarkerHit(markers.targets, pointer, 'fine');
			markers.emphasize(hit.kind === 'mountain' ? hit.mountain.slug : undefined);
		});
	}

	function labelCentre(markers: AtlasMarkers, slug: string) {
		const label = markers.read()!.markers.find((marker) => marker.slug === slug)!.label!;

		return { x: (label.left + label.right) / 2, y: (label.top + label.bottom) / 2 };
	}

	async function labelled() {
		const context = setup();
		lookDown(context.camera, MONT_BLANC.latitude, MONT_BLANC.longitude, 300_000);
		context.markers.set([MONT_BLANC]);
		await attached();
		context.refreshed.mockClear();

		return context;
	}

	it('settles on a mouse resting on a label: the marker is emphasized and stays so', async () => {
		const { markers, refreshed, viewChanged } = await labelled();
		const pointer = labelCentre(markers, MONT_BLANC.slug);
		const dot = markers.read()!.markers[0]!.window!;
		expect(Math.hypot(pointer.x - dot.x, pointer.y - dot.y)).toBeGreaterThan(
			MARKER_HIT.fine.radiusPixels
		);
		pointerAt(markers, refreshed, pointer);

		expect(() => viewChanged()).not.toThrow();
		await attached();

		expect(markers.read()!.hovered).toBe(MONT_BLANC.slug);
		expect(markers.read()!.preview?.slug).toBe(MONT_BLANC.slug);
		expect(refreshed.mock.calls.length).toBeLessThanOrEqual(3);
		const calls = refreshed.mock.calls.length;
		viewChanged();
		expect(markers.read()!.hovered).toBe(MONT_BLANC.slug);
		expect(refreshed.mock.calls.length - calls).toBeLessThanOrEqual(3);
	});

	it('keeps the emphasized marker hittable where its label was, with no label drawn twice', async () => {
		const { markers, refreshed, viewChanged } = await labelled();
		const pointer = labelCentre(markers, MONT_BLANC.slug);
		pointerAt(markers, refreshed, pointer);

		viewChanged();

		const reading = markers.read()!;
		expect(reading.markers[0]!.labelShown).toBe(false);
		expect(markers.targets[0]!.label).toBeDefined();
		expect(resolveMarkerHit(markers.targets, pointer, 'fine').kind).toBe('mountain');
	});

	it('ends the emphasis once the mouse leaves, and names the marker again', async () => {
		const { markers, refreshed, viewChanged } = await labelled();
		pointerAt(markers, refreshed, labelCentre(markers, MONT_BLANC.slug));
		viewChanged();

		pointerAt(markers, refreshed, { x: 1, y: 1 });
		viewChanged();

		expect(markers.read()!.hovered).toBeUndefined();
		expect(markers.read()!.preview).toBeUndefined();
		expect(markers.read()!.markers[0]!.labelShown).toBe(true);
	});

	it('stays bounded even when the listener flips the emphasis on every pass', async () => {
		const { markers, refreshed, viewChanged } = await labelled();
		let flip = false;
		refreshed.mockImplementation(() => {
			flip = !flip;
			markers.emphasize(flip ? MONT_BLANC.slug : undefined);
		});

		expect(() => viewChanged()).not.toThrow();
		expect(refreshed.mock.calls.length).toBeLessThanOrEqual(3);

		refreshed.mockReset();
		viewChanged();
		expect(refreshed).toHaveBeenCalled();
	});

	it('keeps refreshing after a listener that throws, and still releases cleanly', async () => {
		const { markers, refreshed, viewChanged, listeners } = await labelled();
		refreshed.mockImplementationOnce(() => {
			throw new Error('listener failed');
		});
		expect(() => viewChanged()).toThrow('listener failed');

		refreshed.mockClear();
		viewChanged();
		expect(refreshed).toHaveBeenCalledOnce();

		markers.release();
		expect(listeners.size).toBe(0);
	});
});

describe('AtlasMarkers pixel density', () => {
	const value = <T>(property: cesium.Property | undefined) => property!.getValue(NOW) as T;

	it('hands each plate its CSS size, its foot at the same height whatever density it was drawn at', async () => {
		for (const [canvasWidth, ratio] of [
			[800, 1],
			[1600, 2]
		] as const) {
			const { markers, camera, plate } = setup(canvasWidth);
			lookDown(camera, OLYMPUS.latitude, OLYMPUS.longitude, 300_000);

			markers.set([OLYMPUS]);
			await attached();

			const { width, height } = plateSprite(OLYMPUS.name, ratio);
			const name = plate(OLYMPUS.slug)!.billboard!;
			expect(value<string>(name.image)).toBe(`plate:Mount Olympus@${ratio}`);
			expect([value<number>(name.width), value<number>(name.height)]).toEqual([width, height]);
			expect(value<cesium.Cartesian2>(name.pixelOffset)).toEqual(
				new Cartesian2(0, PLATE_INSET - 9)
			);
		}
	});

	it('hands each dot its CSS size whatever density its image was drawn at', async () => {
		const { markers, entity } = setup(1600);

		markers.set([OLYMPUS]);
		await attached();

		const dot = entity(OLYMPUS.slug)!.billboard!;
		expect(value<string>(dot.image)).toBe('dot:rest@2');
		expect(value<number>(dot.width)).toBe(14);
		expect(value<number>(dot.height)).toBe(14);
	});

	it('redraws dots, labels and the preview when the density changes, and keeps the emphasis', async () => {
		const { markers, entity, canvas, sprites } = setup();

		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();
		markers.emphasize(OLYMPUS.slug);
		await attached();

		canvas.width = 1600;
		markers.redrawForDensity();
		await attached();

		const emphasized = entity(OLYMPUS.slug)!;
		expect(value<string>(emphasized.billboard!.image)).toBe('dot:emphasized@2');
		expect(value<string>(entity(ACONCAGUA.slug)!.billboard!.image)).toBe('dot:rest@2');
		expect(sprites.pill).toHaveBeenLastCalledWith(
			OLYMPUS.name,
			expect.any(String),
			2,
			expect.any(Number)
		);
	});

	it('redraws the plates in view when the density changes, keeping the old ones until then', async () => {
		const { markers, camera, canvas, plate, sprites } = setup();
		lookDown(camera, OLYMPUS.latitude, OLYMPUS.longitude, 300_000);
		markers.set([OLYMPUS, ACONCAGUA]);
		await attached();
		let land!: (sprite: SummitSprite) => void;
		sprites.namePlate.mockImplementation(() => new Promise((resolve) => (land = resolve)));

		canvas.width = 1600;
		markers.redrawForDensity();
		expect(plate(OLYMPUS.slug)!.show).toBe(true);
		expect(value<string>(plate(OLYMPUS.slug)!.billboard!.image)).toBe('plate:Mount Olympus@1');

		land(plateSprite(OLYMPUS.name, 2));
		await attached();
		expect(value<string>(plate(OLYMPUS.slug)!.billboard!.image)).toBe('plate:Mount Olympus@2');
		expect(sprites.namePlate.mock.calls).toEqual([
			[OLYMPUS.name, 1],
			[OLYMPUS.name, 2]
		]);
	});

	it('does nothing once released', async () => {
		const { markers, canvas, sprites } = setup();

		markers.set([OLYMPUS]);
		await attached();
		markers.release();
		canvas.width = 1600;
		markers.redrawForDensity();

		expect(sprites.dot).not.toHaveBeenCalledWith('rest', 2);
	});
});
