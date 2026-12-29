import * as cesium from 'cesium';
import { describe, expect, it } from 'vitest';
import { glidePeakFraction, sampleGlide, type GlidePlan, type LookState } from '../glidePath';
import { globeLook, planExploreTransition } from '../transitionPlan';
import type { CesiumModule } from './CesiumModule';
import { ViewerCameraFlight } from './ViewerCameraFlight';

const { Cartesian3, Ellipsoid } = cesium;

interface Placed {
	positionWC: cesium.Cartesian3;
	directionWC: cesium.Cartesian3;
	upWC: cesium.Cartesian3;
}

interface SetView {
	destination: cesium.Cartesian3;
	orientation: { direction: cesium.Cartesian3; up: cesium.Cartesian3 };
}

const ACONCAGUA: LookState = {
	latitude: -32.6531,
	longitude: -70.012,
	altitudeMeters: 6961,
	headingDegrees: 66.87,
	pitchDegrees: -19.85,
	rangeMeters: 17_132,
	framingX: -0.0587,
	framingY: 0.3857
};

const EVEREST: LookState = {
	latitude: 27.9881,
	longitude: 86.925,
	altitudeMeters: 8849,
	headingDegrees: 103.3,
	pitchDegrees: 1.39,
	rangeMeters: 14_828,
	framingX: 0.047,
	framingY: 0.4068
};

function glide(plan: ReturnType<typeof planExploreTransition>): GlidePlan {
	if (plan.mode !== 'glide') {
		throw new Error('expected a glide plan');
	}
	return plan;
}

const ATLAS_LOOK: LookState = {
	...globeLook({ latitude: 20, longitude: 10, altitudeMeters: 0 }),
	rangeMeters: 18_000_000
};

// A camera `heightMeters` above the ground at (latitude, longitude), looking straight down.
function cameraAbove(latitude: number, longitude: number, heightMeters: number) {
	const ground = Cartesian3.fromDegrees(longitude, latitude, 0);
	const normal = Ellipsoid.WGS84.geodeticSurfaceNormal(ground, new Cartesian3());
	const position = Cartesian3.add(
		ground,
		Cartesian3.multiplyByScalar(normal, heightMeters, new Cartesian3()),
		new Cartesian3()
	);
	const direction = Cartesian3.negate(normal, new Cartesian3());
	const up = Cartesian3.normalize(
		Cartesian3.cross(
			Cartesian3.cross(direction, Cartesian3.UNIT_Z, new Cartesian3()),
			direction,
			new Cartesian3()
		),
		new Cartesian3()
	);

	return { position, direction, up };
}

/** Where a point stands across the canvas, from -1 to 1 each way, as Cesium would project it. */
function project(camera: Placed, focus: cesium.Cartesian3, aspect: number) {
	const right = Cartesian3.cross(camera.directionWC, camera.upWC, new Cartesian3());
	const toFocus = Cartesian3.subtract(focus, camera.positionWC, new Cartesian3());
	const depth = Cartesian3.dot(toFocus, camera.directionWC);
	const halfWidth = Math.tan(Math.PI / 6);

	return {
		x: Cartesian3.dot(toFocus, right) / depth / halfWidth,
		y: (Cartesian3.dot(toFocus, camera.upWC) / depth / halfWidth) * aspect
	};
}

function setup(coverRight = 0) {
	const camera = {
		positionWC: new Cartesian3(),
		directionWC: new Cartesian3(),
		upWC: new Cartesian3(),
		frustum: new cesium.PerspectiveFrustum({ fov: Math.PI / 3, aspectRatio: 1000 / 600 }),
		setView(options: SetView) {
			Cartesian3.clone(options.destination, camera.positionWC);
			Cartesian3.clone(options.orientation.direction, camera.directionWC);
			Cartesian3.clone(options.orientation.up, camera.upWC);
		}
	};
	const viewer = {
		camera,
		isDestroyed: () => false,
		scene: { ellipsoid: Ellipsoid.WGS84 }
	};
	const flight = new ViewerCameraFlight(
		cesium as unknown as CesiumModule,
		viewer as never,
		{
			projectFraming: (focus: cesium.Cartesian3) => project(camera, focus, 1000 / 600)
		} as never,
		() => ({ width: 1000, height: 600, coverRight })
	);
	const moveCamera = (pose: ReturnType<typeof cameraAbove>) =>
		camera.setView({
			destination: pose.position,
			orientation: { direction: pose.direction, up: pose.up }
		});

	return { flight, camera, moveCamera };
}

describe('ViewerCameraFlight.look', () => {
	it('reads a free look back while the camera stays where that look put it', () => {
		const { flight } = setup();

		expect(flight.applyLook(ATLAS_LOOK)).toBe(true);
		const look = flight.look();

		expect(look?.latitude).toBe(ATLAS_LOOK.latitude);
		expect(look?.longitude).toBe(ATLAS_LOOK.longitude);
		expect(look?.pitchDegrees).toBeCloseTo(ATLAS_LOOK.pitchDegrees, 6);
		expect(look?.headingDegrees).toBeCloseTo(ATLAS_LOOK.headingDegrees, 6);
		expect(look?.rangeMeters).toBeCloseTo(ATLAS_LOOK.rangeMeters, 0);
	});

	it('reads from the centre of the view once the camera has moved since a free look', () => {
		const { flight, moveCamera } = setup();
		flight.applyLook(ATLAS_LOOK);

		moveCamera(cameraAbove(20, -60, 15_000_000));
		const look = flight.look();

		expect(look?.latitude).toBeCloseTo(20, 6);
		expect(look?.longitude).toBeCloseTo(-60, 6);
		expect(look?.altitudeMeters).toBe(0);
		expect(look?.pitchDegrees).toBeLessThan(-89.9);
		expect(look?.rangeMeters).toBeCloseTo(15_000_000, -1);
	});

	it('keeps the free look focus when the moved camera looks past the globe', () => {
		const { flight, moveCamera } = setup();
		flight.applyLook(ATLAS_LOOK);
		const away = cameraAbove(20, -60, 15_000_000);

		moveCamera({ ...away, direction: Cartesian3.negate(away.direction, new Cartesian3()) });

		expect(flight.look()?.longitude).toBe(ATLAS_LOOK.longitude);
	});

	it('lets a glide interrupted at its apex be re-planned from exactly where it stopped', () => {
		const { flight } = setup();
		const interrupted = glide(planExploreTransition(ACONCAGUA, EVEREST, 'full'));
		const apex = sampleGlide(interrupted, glidePeakFraction(interrupted));
		flight.applyLook(apex);

		const origin = flight.look();
		const replanned = glide(planExploreTransition(origin, ACONCAGUA, 'full'));
		const first = sampleGlide(replanned, 0);

		expect(first.latitude).toBeCloseTo(apex.latitude, 6);
		expect(first.longitude).toBeCloseTo(apex.longitude, 6);
		expect(first.headingDegrees).toBeCloseTo(apex.headingDegrees, 4);
		expect(first.pitchDegrees).toBeCloseTo(apex.pitchDegrees, 4);
		expect(first.rangeMeters / apex.rangeMeters).toBeCloseTo(1, 6);
	});

	describe('with a sheet over the right of the stage', () => {
		const COVER = 340;

		it('places the whole globe, which looks nearly straight down, in the middle of the canvas', () => {
			const { flight, camera } = setup(COVER);

			expect(flight.applyLook(ATLAS_LOOK)).toBe(true);

			const centre = Cartesian3.fromDegrees(ATLAS_LOOK.longitude, ATLAS_LOOK.latitude, 0);
			expect(project(camera, centre, 1000 / 600).x).toBeCloseTo(0, 6);
			expect(flight.look()?.framingX).toBeCloseTo(0, 6);
		});

		it('places a mountain where its view frames it in what the sheet leaves free', () => {
			const { flight, camera } = setup(COVER);

			expect(flight.applyLook(ACONCAGUA)).toBe(true);

			const { longitude, latitude, altitudeMeters, framingX } = ACONCAGUA;
			const summit = Cartesian3.fromDegrees(longitude, latitude, altitudeMeters);
			expect(project(camera, summit, 1000 / 600).x).toBeCloseTo(framingX - COVER / 1000, 6);
			expect(flight.look()?.framingX).toBeCloseTo(framingX, 6);
		});

		it.each([
			['between mountains', ACONCAGUA, EVEREST],
			['down from the whole globe', ATLAS_LOOK, ACONCAGUA]
		])('draws every frame of a flight %s, without a jump', (_name, from, to) => {
			const { flight, camera } = setup(COVER);
			const plan = glide(planExploreTransition(from, to, 'full'));
			const frames = 600;
			let previous: cesium.Cartesian3 | undefined;
			let sharpest = 0;

			for (let frame = 0; frame <= frames; frame += 1) {
				expect(flight.applyLook(sampleGlide(plan, frame / frames)), `frame ${frame}`).toBe(true);
				if (previous) {
					sharpest = Math.max(sharpest, Cartesian3.angleBetween(previous, camera.directionWC));
				}
				previous = Cartesian3.clone(camera.directionWC);
			}

			expect((sharpest * 180) / Math.PI).toBeLessThan(6);
		});
	});
});
