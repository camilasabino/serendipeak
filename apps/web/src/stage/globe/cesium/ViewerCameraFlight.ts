import type { BoundingSphere, Cartesian3, HeadingPitchRange, Viewer } from 'cesium';
import type { SceneTarget } from '../camera';
import type { CameraReading } from '../cameraReading';
import type {
	CameraFlight,
	CameraGlide,
	CameraMove,
	FlightCallbacks,
	GlideCallbacks
} from '../choreography';
import { cameraOffsetFromPose, cesiumVerticalFovRadians, lookAxesForFraming } from '../framing';
import { lookPose, sampleGlide, type LookState } from '../glidePath';
import { centreShare, viewCentreX, type StageSize } from '../stageFrame';
import { readSummitCamera, type CesiumCameraOffset } from '../terrainCamera';
import {
	clearedTravelMeters,
	zoomProgress,
	zoomTravelMeters,
	type ZoomDirection,
	type ZoomResult
} from '../zoomStep';
import type { CesiumModule } from './CesiumModule';
import type { ViewSampler } from './ViewSampler';

const RESET_INPUT_HOLD_MS = 1300;
// Beyond these the camera was moved by someone else, and the dolly must let go of it.
const EXTERNAL_MOVE_METERS = 0.5;
const EXTERNAL_TURN = 1e-4;
// A range this close to the wanted one is already there; moving by less only adds a jitter.
const RANGE_TOLERANCE = 1e-4;

interface ActiveGlide {
	cancel(): void;
}

type Anchor = Pick<LookState, 'latitude' | 'longitude' | 'altitudeMeters'>;

export class ViewerCameraFlight implements CameraFlight {
	private anchor: Anchor | undefined;
	// Where the camera stood when a free look set the anchor; undefined when a mountain did.
	private lookPlacement: Cartesian3 | undefined;
	private activeGlide: ActiveGlide | undefined;
	private inputHold: ReturnType<typeof setTimeout> | undefined;
	private activeZoom: ActiveGlide | undefined;
	private readonly scratchFocus: Cartesian3;
	private readonly scratchEnu: InstanceType<CesiumModule['Matrix4']>;
	private readonly scratchPosition: Cartesian3;
	private readonly scratchLook: Cartesian3;
	private readonly scratchLookUp: Cartesian3;
	private readonly scratchAxis: Cartesian3;

	constructor(
		private readonly cesium: CesiumModule,
		private readonly viewer: Viewer,
		private readonly sampler: ViewSampler,
		private readonly measureStage: () => StageSize
	) {
		this.scratchFocus = new cesium.Cartesian3();
		this.scratchEnu = new cesium.Matrix4();
		this.scratchPosition = new cesium.Cartesian3();
		this.scratchLook = new cesium.Cartesian3();
		this.scratchLookUp = new cesium.Cartesian3();
		this.scratchAxis = new cesium.Cartesian3();
	}

	fly(move: CameraMove, { onComplete, onCancel }: FlightCallbacks): void {
		const { Matrix4, EasingFunction } = this.cesium;
		const { camera } = this.viewer;

		this.cancelZoom();
		this.anchorOn(move.target);
		const oriented = this.framedOrientation(move.target, move.offset);
		if (!oriented) {
			camera.flyToBoundingSphere(this.summitSphere(move.target), {
				duration: move.durationSeconds,
				easingFunction: EasingFunction.QUADRATIC_IN_OUT,
				offset: this.offsetRange(move.offset),
				maximumHeight: move.maximumHeightMeters,
				complete: onComplete,
				cancel: onCancel
			});
			return;
		}

		camera.flyTo({
			destination: this.framedDestination(move.target, move.offset),
			orientation: oriented,
			duration: move.durationSeconds,
			easingFunction: EasingFunction.QUADRATIC_IN_OUT,
			maximumHeight: move.maximumHeightMeters,
			complete: onComplete,
			cancel: onCancel,
			endTransform: Matrix4.IDENTITY
		});
	}

	glide(
		{ target, offset, plan }: CameraGlide,
		{ onApproach, onComplete, onCancel, onFail }: GlideCallbacks
	): void {
		const controller = this.viewer.scene.screenSpaceCameraController;
		const approachFraction = plan.phases[1].startFraction;
		let startedAt: number | undefined;
		let approached = false;
		let finished = false;
		let removeFrameListener = () => {};

		const end = () => {
			finished = true;
			removeFrameListener();
			if (this.activeGlide === handle) {
				this.activeGlide = undefined;
			}
			controller.enableInputs = true;
		};
		const handle: ActiveGlide = {
			cancel() {
				if (finished) {
					return;
				}
				end();
				onCancel();
			}
		};
		const fail = (error: unknown) => {
			if (finished) {
				return;
			}
			end();
			onFail(error);
		};

		this.activeGlide?.cancel();
		this.cancelZoom();
		controller.enableInputs = false;
		this.activeGlide = handle;
		removeFrameListener = this.viewer.scene.preUpdate.addEventListener(() => {
			if (finished) {
				return;
			}
			try {
				const now = performance.now();
				startedAt ??= now;
				const fraction = (now - startedAt) / 1000 / plan.durationSeconds;
				if (fraction >= 1) {
					this.jump(target, offset);
					end();
					onComplete();
					return;
				}
				this.applyLook(sampleGlide(plan, fraction));
				if (!approached && fraction >= approachFraction) {
					approached = true;
					onApproach();
				}
			} catch (error) {
				fail(error);
			}
		});
	}

	jump(target: SceneTarget, offset: CesiumCameraOffset): void {
		this.cancelZoom();
		this.viewer.camera.viewBoundingSphere(this.summitSphere(target), this.offsetRange(offset));
		const oriented = this.framedOrientation(target, offset);
		this.unlockCamera(oriented?.direction, oriented?.up);
		this.anchorOn(target);
	}

	look(): LookState | undefined {
		const view = this.summitView(this.lookAnchor());
		if (!view) {
			return undefined;
		}
		const { reading, framing } = view;
		if (
			!Number.isFinite(reading.headingDegrees) ||
			!Number.isFinite(reading.pitchDegrees) ||
			!(reading.displayRangeMeters > 0)
		) {
			return undefined;
		}

		return {
			...view.anchor,
			headingDegrees: reading.headingDegrees,
			pitchDegrees: reading.pitchDegrees,
			rangeMeters: reading.displayRangeMeters,
			framingX: framing?.x ?? 0,
			framingY: framing?.y ?? 0
		};
	}

	cameraReading(): CameraReading | undefined {
		const view = this.summitView();
		if (!view) {
			return undefined;
		}
		const { reading, framing } = view;

		return {
			headingDegrees: reading.headingDegrees,
			pitchDegrees: reading.pitchDegrees,
			rangeMeters: reading.baseRangeMeters,
			...(framing ? { framing } : {}),
			displayRangeMeters: reading.displayRangeMeters,
			stage: this.measureStage()
		};
	}

	// A free look's focus describes the camera only while the camera stays where that look put it.
	// Once the atlas orbit or the reader has moved it, a flight planned from that stale focus starts
	// off-centre, even at a positive pitch, and swings across the globe; the point under the centre
	// of the view is what the reader is actually looking at.
	private lookAnchor(): Anchor | undefined {
		if (!this.anchor || !this.lookPlacement || this.viewer.isDestroyed()) {
			return this.anchor;
		}

		const { camera } = this.viewer;
		if (
			this.cesium.Cartesian3.equalsEpsilon(
				camera.positionWC,
				this.lookPlacement,
				0,
				EXTERNAL_MOVE_METERS
			)
		) {
			return this.anchor;
		}

		return this.centreOfView() ?? this.anchor;
	}

	private centreOfView(): Anchor | undefined {
		const { Cartographic, IntersectionTests, Ray } = this.cesium;
		const { camera, scene } = this.viewer;
		const ray = new Ray(camera.positionWC, camera.directionWC);
		const hit = IntersectionTests.rayEllipsoid(ray, scene.ellipsoid);
		if (!hit || !(hit.start > 0)) {
			return undefined;
		}

		const ground = Cartographic.fromCartesian(Ray.getPoint(ray, hit.start), scene.ellipsoid);
		if (!ground) {
			return undefined;
		}

		return {
			latitude: (ground.latitude * 180) / Math.PI,
			longitude: (ground.longitude * 180) / Math.PI,
			altitudeMeters: 0
		};
	}

	private summitView(anchor: Anchor | undefined = this.anchor) {
		if (!anchor || this.viewer.isDestroyed()) {
			return undefined;
		}

		const { Cartesian3, Matrix4, Transforms } = this.cesium;
		const focus = Cartesian3.fromDegrees(anchor.longitude, anchor.latitude, anchor.altitudeMeters);
		const inverse = Matrix4.inverse(Transforms.eastNorthUpToFixedFrame(focus), new Matrix4());
		const offset = Matrix4.multiplyByPoint(
			inverse,
			this.viewer.camera.positionWC,
			new Cartesian3()
		);
		const size = this.measureStage();
		const reading = readSummitCamera(offset.x, offset.y, offset.z, size.width, size.height);
		const drawn = this.sampler.projectFraming(focus);

		return {
			anchor,
			reading,
			framing: drawn && { x: drawn.x - this.centreX(reading.pitchDegrees), y: drawn.y }
		};
	}

	cancel(): void {
		this.cancelZoom();
		this.activeGlide?.cancel();
		this.viewer.camera.cancelFlight();
	}

	applyLook(look: LookState): boolean {
		if (this.viewer.isDestroyed()) {
			return false;
		}

		this.cancelZoom();
		if (!this.posePlacing(look)) {
			return false;
		}

		this.viewer.camera.setView({
			destination: this.scratchPosition,
			orientation: { direction: this.scratchLook, up: this.scratchLookUp },
			endTransform: this.cesium.Matrix4.IDENTITY
		});
		this.anchorOnLook(look, this.scratchPosition);

		return true;
	}

	/**
	 * Slides the camera along its line of sight until it is `rangeMeters` from where that line meets
	 * the ellipsoid. Orientation and the point looked at stay put, so a turning globe keeps its
	 * turn. False when the camera cannot be placed, such as when it looks away from the globe.
	 */
	setRange(rangeMeters: number): boolean {
		if (this.viewer.isDestroyed() || !(rangeMeters > 0)) {
			return false;
		}

		const { Cartesian3, IntersectionTests, Matrix4, Ray } = this.cesium;
		const { camera, scene } = this.viewer;
		const position = Cartesian3.clone(camera.positionWC);
		const direction = Cartesian3.clone(camera.directionWC);
		const up = Cartesian3.clone(camera.upWC);
		const hit = IntersectionTests.rayEllipsoid(new Ray(position, direction), scene.ellipsoid);
		if (!hit || !(hit.start > 0)) {
			return false;
		}
		if (Math.abs(hit.start - rangeMeters) <= hit.start * RANGE_TOLERANCE) {
			return true;
		}

		this.cancelZoom();
		const travel = Cartesian3.multiplyByScalar(
			direction,
			hit.start - rangeMeters,
			new Cartesian3()
		);
		const destination = Cartesian3.add(position, travel, travel);
		camera.setView({
			destination,
			orientation: { direction, up },
			endTransform: Matrix4.IDENTITY
		});

		return true;
	}

	flyToLook(
		look: LookState,
		durationSeconds: number,
		{ onComplete, onCancel }: FlightCallbacks
	): boolean {
		if (this.viewer.isDestroyed()) {
			return false;
		}

		this.cancelZoom();
		if (!this.posePlacing(look)) {
			return false;
		}

		const { Cartesian3, EasingFunction, Matrix4 } = this.cesium;
		this.anchorOnLook(look, this.scratchPosition);
		this.viewer.camera.flyTo({
			destination: Cartesian3.clone(this.scratchPosition),
			orientation: {
				direction: Cartesian3.clone(this.scratchLook),
				up: Cartesian3.clone(this.scratchLookUp)
			},
			duration: durationSeconds,
			easingFunction: EasingFunction.QUADRATIC_IN_OUT,
			complete: onComplete,
			cancel: onCancel,
			endTransform: Matrix4.IDENTITY
		});

		return true;
	}

	// Leaves the camera position and axes of `look` in the scratch vectors.
	private posePlacing(look: LookState): boolean {
		const frustum = this.activeFrustum();
		if (!frustum) {
			return false;
		}

		const pose = lookPose(
			{ ...look, framingX: look.framingX + this.centreX(look.pitchDegrees) },
			frustum.fovy,
			frustum.aspect
		);
		if (!pose) {
			return false;
		}

		const { Cartesian3, Matrix4, Transforms } = this.cesium;
		Cartesian3.fromDegrees(
			look.longitude,
			look.latitude,
			look.altitudeMeters,
			undefined,
			this.scratchFocus
		);
		const enu = Transforms.eastNorthUpToFixedFrame(this.scratchFocus, undefined, this.scratchEnu);
		const { cameraFromFocus, axes } = pose;
		Matrix4.multiplyByPoint(
			enu,
			Cartesian3.fromElements(
				cameraFromFocus.x,
				cameraFromFocus.y,
				cameraFromFocus.z,
				this.scratchAxis
			),
			this.scratchPosition
		);
		Matrix4.multiplyByPointAsVector(
			enu,
			Cartesian3.fromElements(
				axes.direction.x,
				axes.direction.y,
				axes.direction.z,
				this.scratchAxis
			),
			this.scratchLook
		);
		Matrix4.multiplyByPointAsVector(
			enu,
			Cartesian3.fromElements(axes.up.x, axes.up.y, axes.up.z, this.scratchAxis),
			this.scratchLookUp
		);
		Cartesian3.normalize(this.scratchLook, this.scratchLook);
		Cartesian3.normalize(this.scratchLookUp, this.scratchLookUp);

		return true;
	}

	private anchorOnLook(look: LookState, placement: Cartesian3): void {
		this.anchor = {
			latitude: look.latitude,
			longitude: look.longitude,
			altitudeMeters: look.altitudeMeters
		};
		this.lookPlacement = this.cesium.Cartesian3.clone(placement, this.lookPlacement);
	}

	// A dolly toward the middle of the reader's view: the heading, tilt and the focus there stay put
	// because the camera keeps one fixed orientation and only slides along that line of sight.
	// `flyTo` is avoided on purpose: it interpolates heading, pitch and roll in the local frame of
	// each intermediate position, which swings the view mid-flight. Choreography owns the camera
	// while it runs, so callers gate on it before asking.
	zoom(step: ZoomDirection, durationSeconds: number): ZoomResult {
		if (this.viewer.isDestroyed()) {
			return 'unavailable';
		}

		const { Cartesian2, Cartesian3, Cartographic, Matrix4 } = this.cesium;
		const { camera, scene } = this.viewer;
		const center = new Cartesian2(
			(scene.canvas.clientWidth / 2) * (1 + viewCentreX(this.measureStage())),
			scene.canvas.clientHeight / 2
		);
		const ray = camera.getPickRay(center);
		const focus = (ray && scene.globe.pick(ray, scene)) ?? camera.pickEllipsoid(center);
		const start = Cartesian3.clone(camera.positionWC);
		const here = Cartographic.fromCartesian(start);
		const direction = Cartesian3.clone(camera.directionWC);
		const path = this.sampler.centreDirection(new Cartesian3());
		const focusDistance = focus
			? Cartesian3.distance(start, focus)
			: this.summitDepthMeters(start, path);
		if (focusDistance === undefined || !here) {
			return 'unavailable';
		}

		const up = Cartesian3.clone(camera.upWC);
		const surfaceUp = scene.ellipsoid.geodeticSurfaceNormal(start, new Cartesian3());
		const wanted = zoomTravelMeters(step, {
			focusDistanceMeters: focusDistance,
			cameraHeightMeters: here.height,
			climbPerMeterBack: -Cartesian3.dot(path, surfaceUp)
		});
		const probe = new Cartesian3();
		const sample = new Cartographic();
		const travel = clearedTravelMeters(wanted, (distance) => {
			Cartesian3.multiplyByScalar(path, distance, probe);
			Cartesian3.add(start, probe, probe);
			if (!Cartographic.fromCartesian(probe, undefined, sample)) {
				return undefined;
			}
			const ground = scene.globe.getHeight(sample);
			return ground === undefined ? undefined : sample.height - ground;
		});
		if (travel === 0) {
			return 'limit';
		}

		this.cancelZoom();
		const place = (fraction: number, result: Cartesian3) => {
			Cartesian3.multiplyByScalar(path, travel * zoomProgress(fraction), result);
			return Cartesian3.add(start, result, result);
		};
		const apply = (position: Cartesian3) =>
			camera.setView({
				destination: position,
				orientation: { direction, up },
				endTransform: Matrix4.IDENTITY
			});

		if (!(durationSeconds > 0)) {
			apply(place(1, new Cartesian3()));
			return 'zoomed';
		}

		const position = Cartesian3.clone(start);
		const applied = Cartesian3.clone(start);
		const appliedDirection = Cartesian3.clone(direction);
		let startedAt: number | undefined;
		let removeFrameListener = () => {};
		const handle: ActiveGlide = {
			cancel: () => {
				removeFrameListener();
				if (this.activeZoom === handle) {
					this.activeZoom = undefined;
				}
			}
		};

		this.activeZoom = handle;
		removeFrameListener = scene.preUpdate.addEventListener(() => {
			const now = performance.now();
			startedAt ??= now;
			const fraction = Math.min(1, (now - startedAt) / 1000 / durationSeconds);

			// Direct input or another animation moved the camera since the last frame: it is theirs now.
			const moved = !Cartesian3.equalsEpsilon(camera.positionWC, applied, 0, EXTERNAL_MOVE_METERS);
			const turned = !Cartesian3.equalsEpsilon(
				camera.directionWC,
				appliedDirection,
				EXTERNAL_TURN,
				0
			);
			if (moved || turned) {
				handle.cancel();
				return;
			}

			apply(place(fraction, position));
			Cartesian3.clone(position, applied);
			Cartesian3.clone(camera.directionWC, appliedDirection);
			if (fraction >= 1) {
				handle.cancel();
			}
		});

		return 'zoomed';
	}

	// A view framed at the horizon or above it has a centre ray that meets neither terrain nor the
	// ellipsoid, so there is no surface focus to scale a step by. The summit it was framed around
	// still gives the scale: how far ahead of the camera, along its view line, the summit lies.
	private summitDepthMeters(start: Cartesian3, direction: Cartesian3): number | undefined {
		if (!this.anchor) {
			return undefined;
		}

		const { Cartesian3 } = this.cesium;
		const summit = Cartesian3.fromDegrees(
			this.anchor.longitude,
			this.anchor.latitude,
			this.anchor.altitudeMeters
		);
		const depth = Cartesian3.dot(Cartesian3.subtract(summit, start, summit), direction);

		return depth > 0 && Number.isFinite(depth) ? depth : undefined;
	}

	holdInputs(): void {
		const controller = this.viewer.scene.screenSpaceCameraController;

		this.releaseInputHold();
		controller.enableInputs = false;
		this.inputHold = setTimeout(() => {
			this.inputHold = undefined;
			if (!this.activeGlide && !this.viewer.isDestroyed()) {
				controller.enableInputs = true;
			}
		}, RESET_INPUT_HOLD_MS);
	}

	release(): void {
		this.releaseInputHold();
		this.activeGlide?.cancel();
		this.cancelZoom();
	}

	private releaseInputHold(): void {
		clearTimeout(this.inputHold);
		this.inputHold = undefined;
	}

	private cancelZoom(): void {
		this.activeZoom?.cancel();
	}

	private anchorOn(target: SceneTarget): void {
		this.anchor = {
			latitude: target.latitude,
			longitude: target.longitude,
			altitudeMeters: target.elevationMeters
		};
		this.lookPlacement = undefined;
	}

	private summitFixed(target: SceneTarget): Cartesian3 {
		return this.cesium.Cartesian3.fromDegrees(
			target.longitude,
			target.latitude,
			target.elevationMeters
		);
	}

	private summitSphere(target: SceneTarget): BoundingSphere {
		return new this.cesium.BoundingSphere(this.summitFixed(target), 1);
	}

	private offsetRange(offset: CesiumCameraOffset): HeadingPitchRange {
		return new this.cesium.HeadingPitchRange(
			offset.headingRadians,
			offset.pitchRadians,
			offset.rangeMeters
		);
	}

	private activeFrustum(): { fovy: number; aspect: number } | undefined {
		const frustum = this.viewer.camera.frustum;
		if (!(frustum instanceof this.cesium.PerspectiveFrustum) || typeof frustum.fov !== 'number') {
			return undefined;
		}

		const size = this.measureStage();
		const aspect =
			typeof frustum.aspectRatio === 'number' && frustum.aspectRatio > 0
				? frustum.aspectRatio
				: size.width / size.height;
		if (!(aspect > 0)) {
			return undefined;
		}

		const fovy =
			typeof frustum.fovy === 'number' && Number.isFinite(frustum.fovy)
				? frustum.fovy
				: cesiumVerticalFovRadians(frustum.fov, aspect);
		if (!(fovy > 0) || !Number.isFinite(fovy)) {
			return undefined;
		}

		return { fovy, aspect };
	}

	/** The middle of the reader's view, as far as a view with this pitch can be centred on it. */
	private centreX(pitchDegrees: number): number {
		const downwardSine = Math.sin((pitchDegrees * Math.PI) / 180);

		return viewCentreX(this.measureStage()) * centreShare(downwardSine);
	}

	private framedOrientation(
		target: SceneTarget,
		offset: CesiumCameraOffset
	): { direction: Cartesian3; up: Cartesian3 } | undefined {
		const pitchDegrees = (offset.pitchRadians * 180) / Math.PI;
		const framing = { x: offset.framingX + this.centreX(pitchDegrees), y: offset.framingY };
		if (framing.x === 0 && framing.y === 0) {
			return undefined;
		}

		const frustum = this.activeFrustum();
		if (!frustum) {
			return undefined;
		}

		const local = this.localOffset(offset);
		const axes = lookAxesForFraming(local, framing, frustum.fovy, frustum.aspect);
		if (!axes) {
			return undefined;
		}

		const { Cartesian3, Matrix4, Transforms } = this.cesium;
		const enu = Transforms.eastNorthUpToFixedFrame(this.summitFixed(target));
		const direction = Matrix4.multiplyByPointAsVector(
			enu,
			new Cartesian3(axes.direction.x, axes.direction.y, axes.direction.z),
			new Cartesian3()
		);
		const up = Matrix4.multiplyByPointAsVector(
			enu,
			new Cartesian3(axes.up.x, axes.up.y, axes.up.z),
			new Cartesian3()
		);
		Cartesian3.normalize(direction, direction);
		Cartesian3.normalize(up, up);

		return { direction, up };
	}

	private framedDestination(target: SceneTarget, offset: CesiumCameraOffset): Cartesian3 {
		const { Cartesian3, Matrix4, Transforms } = this.cesium;
		const local = this.localOffset(offset);

		return Matrix4.multiplyByPoint(
			Transforms.eastNorthUpToFixedFrame(this.summitFixed(target)),
			new Cartesian3(local.x, local.y, local.z),
			new Cartesian3()
		);
	}

	private localOffset(offset: CesiumCameraOffset) {
		return cameraOffsetFromPose(
			(offset.headingRadians * 180) / Math.PI,
			(offset.pitchRadians * 180) / Math.PI,
			offset.rangeMeters
		);
	}

	private unlockCamera(direction?: Cartesian3, up?: Cartesian3): void {
		const { Cartesian3, Matrix4 } = this.cesium;
		const { camera } = this.viewer;

		camera.setView({
			destination: Cartesian3.clone(camera.positionWC),
			orientation: {
				direction: direction ?? Cartesian3.clone(camera.directionWC),
				up: up ?? Cartesian3.clone(camera.upWC)
			},
			endTransform: Matrix4.IDENTITY
		});
	}
}
