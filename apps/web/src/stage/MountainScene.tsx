import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { readCesiumConfig } from '../config/readPublicConfig';
import { InspectionElevation } from '../inspection/elevation/InspectionElevation';
import { pageElevationSource } from '../inspection/elevation/pageElevationSource';
import { useLocale } from '../i18n/LocaleContext';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import { cesiumSceneFactory } from './cesiumSceneFactory';
import { sceneCanRetry } from './experience';
import type { AtlasMarker } from './globe/atlasMarkers';
import type { AtlasView } from './globe/atlasView';
import type { SceneTarget } from './globe/camera';
import type { CameraReading } from './globe/cameraReading';
import type { StageSurface } from './globe/imagery';
import type { MarkerActivation } from './globe/markerActivation';
import type { ResetResult } from './globe/mountainCamera';
import type { SightedSummit, SummitSightings } from './globe/summitSighting';
import { GroundInspectionLayer, useGroundSnapshot } from './controls/GroundInspectionLayer';
import { StageControls, type MarkerToggle } from './controls/StageControls';
import { GroundInspection } from './GroundInspection';
import styles from './MountainScene.module.css';
import type { PresentationObserver } from './SceneSession';
import type { SceneStore } from './SceneStore';
import { SceneStatus } from './SceneStatus';
import { useStage } from './useStage';
import type { SceneFactory } from './StageBinding';
import type { StageFullscreen } from './useStageFullscreen';

// Next inlines NEXT_PUBLIC_* only for literal reads, so each variable is named here.
const CESIUM_CONFIG = readCesiumConfig({
	NEXT_PUBLIC_CESIUM_ION_TOKEN: process.env.NEXT_PUBLIC_CESIUM_ION_TOKEN,
	NEXT_PUBLIC_CESIUM_IMAGERY_MODE: process.env.NEXT_PUBLIC_CESIUM_IMAGERY_MODE
});
const ION_TOKEN = CESIUM_CONFIG.ionToken ?? undefined;
const STAGE_CONFIG = {
	isDevelopment: process.env.NODE_ENV === 'development',
	imageryMode: CESIUM_CONFIG.imageryMode
};
const SCENE_FACTORIES: Record<StageSurface, SceneFactory> = {
	public: cesiumSceneFactory({ ...STAGE_CONFIG, surface: 'public' }),
	'camera-editor': cesiumSceneFactory({ ...STAGE_CONFIG, surface: 'camera-editor' })
};

/** What a surface laid over the stage may ask of the scene, without owning it. */
export interface StageController {
	readCamera(): CameraReading | undefined;
	resetView(): ResetResult;
	/** Emphasizes an atlas marker for as long as it is asked to, as a pointer on it would. */
	highlightMarker(slug: string | undefined): void;
}

interface MountainSceneProps {
	store: SceneStore;
	target: SceneTarget | undefined;
	atlas?: AtlasView;
	/** The atlas markers drawn now; none while the reader has hidden them, and off the atlas. */
	markers?: readonly AtlasMarker[];
	/** Whether the presented mountain's summit marker is drawn; it is unless the reader hid it. */
	summitMarkerVisible?: boolean;
	/** The reader's switch for every marker on the globe, drawn or not: it stays while they are away. */
	markerToggle?: MarkerToggle;
	/** Another view is drawn over the globe, which goes on beneath it. */
	covered?: boolean;
	/** The whole stage's fullscreen, owned by the page so the map laid over the globe shares it. */
	fullscreen: StageFullscreen;
	/** Offers the reader an orbit around the presented mountain; never shown on the atlas. */
	mountainOrbit?: boolean;
	/**
	 * Offers Point info on the presented mountain, never on the atlas. False while another view
	 * covers the globe, which ends the tool.
	 */
	pointInfo?: boolean;
	/** Summits near the presented mountain, followed relative to the camera; none off a mountain. */
	nearbySummits?: readonly SightedSummit[];
	/** Where the nearby summits lie relative to the camera, once the mountain is presented. */
	onSightings?: (sightings: SummitSightings | undefined) => void;
	observer: PresentationObserver;
	controllerRef?: Ref<StageController>;
	onMarkerActivate?: (activation: MarkerActivation) => void;
	/** The stage changed shape, so a point on the globe no longer marks the same place. */
	onStageResize?: () => void;
	/**
	 * The camera editor presents the mountain exactly as its camera is stored, because it saves what
	 * it shows, and over production imagery. Public pages make room for what floats over the stage.
	 */
	surface?: StageSurface;
	/** Laid over the globe inside the stage, so it stays with the globe in fullscreen. */
	children?: ReactNode;
}

export default function MountainScene({
	store,
	target,
	atlas,
	markers,
	summitMarkerVisible = true,
	markerToggle,
	covered = false,
	fullscreen,
	mountainOrbit = false,
	pointInfo = false,
	nearbySummits,
	onSightings,
	observer,
	controllerRef,
	onMarkerActivate,
	onStageResize,
	surface = 'public',
	children
}: MountainSceneProps) {
	const unitSystem = useUnitSystem();
	const locale = useLocale();
	const [ground] = useState(
		() => new GroundInspection(new InspectionElevation(pageElevationSource))
	);
	const inspection = useGroundSnapshot(ground.inspection);
	const pointInfoButtonRef = useRef<HTMLButtonElement>(null);
	const focusPointInfoRef = useRef(false);
	const [helpOpen, setHelpOpen] = useState(false);
	// The one mountain places are taken around: leaving it, however, ends the tool.
	const inspected = pointInfo ? target?.slug : undefined;
	useEffect(() => ground.setSubject(inspected), [ground, inspected]);
	const {
		viewportRef,
		clearAreaRef,
		snapshot,
		resetView,
		zoomView,
		toggleRotation,
		toggleMountainOrbit,
		readCamera,
		highlightMarker,
		retry
	} = useStage({
		store,
		ionToken: ION_TOKEN,
		sceneFactory: SCENE_FACTORIES[surface],
		target,
		atlas,
		markers,
		summitMarkerVisible,
		covered,
		nearbySummits,
		unitSystem,
		locale,
		observer,
		onMarkerActivate,
		onSightings,
		onStageResize,
		ground
	});
	useImperativeHandle(controllerRef, () => ({ readCamera, resetView, highlightMarker }), [
		readCamera,
		resetView,
		highlightMarker
	]);
	const { state } = snapshot;
	const offersPointInfo = inspected !== undefined;
	const togglePointInfo = () => {
		if (inspection.phase !== 'inactive') {
			ground.stop();
			return;
		}
		focusPointInfoRef.current = true;
		ground.start();
	};

	return (
		<div className={styles.scene}>
			<div ref={viewportRef} className={styles.viewport} />
			{surface === 'public' && (
				<div ref={clearAreaRef} className={styles.clearArea} data-stage-clear="" />
			)}
			<StageControls
				snapshot={snapshot}
				onReset={resetView}
				onZoom={zoomView}
				onToggleRotation={toggleRotation}
				onToggleMountainOrbit={mountainOrbit ? toggleMountainOrbit : undefined}
				fullscreen={fullscreen}
				markerToggle={markerToggle}
				pointInfo={
					offersPointInfo
						? {
								active: inspection.phase !== 'inactive',
								onToggle: togglePointInfo,
								buttonRef: pointInfoButtonRef
							}
						: undefined
				}
				onHelpOpenChange={setHelpOpen}
				onAtlas={atlas !== undefined}
			/>
			{offersPointInfo && state.status === 'ready' && (
				<GroundInspectionLayer
					tool={ground}
					buttonRef={pointInfoButtonRef}
					focusRequestRef={focusPointInfoRef}
					tooltipsSuppressed={helpOpen}
				/>
			)}
			{children}
			<SceneStatus state={state} onRetry={sceneCanRetry(state) ? retry : undefined} />
		</div>
	);
}
