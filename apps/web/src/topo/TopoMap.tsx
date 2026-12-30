import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	useSyncExternalStore,
	type ReactNode
} from 'react';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import {
	RESET_GLYPH,
	SURROUNDINGS_GLYPH,
	ZOOM_IN_GLYPH,
	ZOOM_OUT_GLYPH
} from '../stage/controls/controlGlyphs';
import { focusStageControl } from '../stage/controls/focusStageControl';
import { FullscreenControl } from '../stage/controls/FullscreenControl';
import { MarkerVisibilityControl } from '../stage/controls/MarkerVisibilityControl';
import { MoreControls } from '../stage/controls/MoreControls';
import { NavigationHelp } from '../stage/controls/NavigationHelp';
import buttonStyles from '../stage/controls/StageButton.module.css';
import type { MarkerToggle } from '../stage/controls/StageControls';
import controlStyles from '../stage/controls/StageControls.module.css';
import { Tooltip, TooltipSuppressionProvider } from '../stage/controls/Tooltip';
import { useCompactControls } from '../stage/controls/useCompactControls';
import type { NavigationHelpContext } from '../stage/navigationGuide';
import type { StageFullscreen } from '../stage/useStageFullscreen';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import type { TerrainElevationSource } from '../inspection/elevation/TerrainElevationSource';
import { TERRAIN_ELEVATION_IDLE } from '../inspection/elevation/terrainElevation';
import { CopyNotice } from '../inspection/CopyNotice';
import { INSPECTION_INACTIVE } from '../inspection/inspection';
import { inspectionAnnouncement } from '../inspection/inspectionCopy';
import { InspectControl } from '../inspection/InspectControl';
import { InspectionPanel } from '../inspection/InspectionPanel';
import { MapContextMenu } from '../inspection/MapContextMenu';
import { MapCenterCrosshair } from '../inspection/MapCenterCrosshair';
import { INACTIVE, isPicking } from './measurement';
import { measurementAnnouncement } from './measurementCopy';
import { MeasureControl } from './MeasureControl';
import { MeasurementPanel } from './MeasurementPanel';
import type { CreateTopoMapScene, TopoSummit } from './TopoMapScene';
import { TopoFailure } from './TopoFailure';
import styles from './TopoMap.module.css';
import { OneFingerControl } from './OneFingerControl';
import { useTouchScrollsPage } from './pageScroll';
import { TopoMapSession, type TopoMapStatus } from './TopoMapSession';
import { TopoNearbyMarkers, type TopoMapView } from './TopoNearbyMarkers';
import { TOPO_COPY } from './topoCopy';
import { useReportMapLoading } from './useMapLoading';
import { useCoordinateCopy } from '../inspection/useCoordinateCopy';

export interface TopoMapProps {
	summit: TopoSummit;
	/** The presented mountain's neighbours, marked where the map shows them. */
	nearby: readonly NearbyMountain[];
	/** The stage's one switch for its markers, shared with the 3D stage. */
	markerToggle: MarkerToggle;
	/** The stage's one fullscreen, shared with the 3D stage. */
	fullscreen: StageFullscreen;
	/** Leaves the map for the 3D stage. */
	onExit: () => void;
	/** Whether the map is still without a view to show, and so is to stay covered. */
	onLoadingChange: (loading: boolean) => void;
}

interface TopoMapViewProps extends TopoMapProps {
	createScene: CreateTopoMapScene;
	elevationSource: TerrainElevationSource;
}

/**
 * The topographic map of the presented summit, inside the stage. Each attempt is one session over
 * the same container: Try again after a failure starts a new one, and unmounting disposes of it.
 * Its controls are the 3D stage's, in the same places, less what only a globe has.
 */
export function TopoMap({
	summit,
	nearby,
	markerToggle,
	fullscreen,
	onExit,
	onLoadingChange,
	createScene,
	elevationSource
}: TopoMapViewProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const sessionRef = useRef<TopoMapSession | undefined>(undefined);
	const summitRef = useRef(summit);
	const unitSystem = useUnitSystem();
	const unitSystemRef = useRef(unitSystem);
	const locale = useLocale();
	const copy = useCopy(TOPO_COPY);
	const localeRef = useRef(locale);
	const markersShown = markerToggle.shown;
	const markersShownRef = useRef(markersShown);
	const [status, setStatus] = useState<TopoMapStatus>('loading');
	const [attempt, setAttempt] = useState(0);
	const [helpOpen, setHelpOpen] = useState(false);
	const compact = useCompactControls();
	const [oneFinger, setOneFinger] = useState(false);
	const { notice: copyNotice, copyCoordinates } = useCoordinateCopy();
	const measureButtonRef = useRef<HTMLButtonElement>(null);
	const inspectButtonRef = useRef<HTMLButtonElement>(null);
	const markCenterRef = useRef<HTMLButtonElement>(null);
	const focusMarkCenter = useRef(false);
	// Only where a finger would scroll the page is there anything to choose; fullscreen, and a layout
	// beside the page, always let one finger move the map.
	const offersOneFinger = useTouchScrollsPage() && !fullscreen.active;
	if (oneFinger && !offersOneFinger) {
		setOneFinger(false);
	}
	// Marks over the map mount only once it is ready, and a new attempt unmounts them first, so the
	// session they reach through this is always the one that drew the map they are laid over.
	const [view] = useState<TopoMapView>(() => ({
		project: (latitude, longitude) => sessionRef.current?.project(latitude, longitude),
		size: () => sessionRef.current?.size(),
		occupied: () => sessionRef.current?.occupied() ?? [],
		subscribeView: (listener) => sessionRef.current?.subscribeView(listener) ?? (() => undefined)
	}));
	const offersNearby = nearby.length > 0;
	// Whether some neighbour can share a frame with the summit depends on the map's size, so it is read
	// from the session again whenever the map's view changes, and the button follows a resize. The
	// session exists before the map reports ready, and a new attempt reports ready again: the status
	// is what makes this subscribe to the session that drew the map.
	const subscribeSurroundings = useCallback(
		(listener: () => void) =>
			status === 'ready'
				? (sessionRef.current?.subscribeView(listener) ?? (() => undefined))
				: () => undefined,
		[status]
	);
	const offersSurroundings = useSyncExternalStore(
		subscribeSurroundings,
		() => sessionRef.current?.canViewSurroundings() ?? false,
		() => false
	);
	// The measurement belongs to the session, which also drops it with the map; the page only reads it.
	const subscribeMeasurement = useCallback(
		(listener: () => void) =>
			status === 'ready'
				? (sessionRef.current?.measurement.subscribe(listener) ?? (() => undefined))
				: () => undefined,
		[status]
	);
	const measurement = useSyncExternalStore(
		subscribeMeasurement,
		() => sessionRef.current?.measurement.snapshot() ?? INACTIVE,
		() => INACTIVE
	);
	const measuring = measurement.phase !== 'inactive';
	// Likewise the inspection, which the session never lets run with the measurement.
	const subscribeInspection = useCallback(
		(listener: () => void) =>
			status === 'ready'
				? (sessionRef.current?.inspection.subscribe(listener) ?? (() => undefined))
				: () => undefined,
		[status]
	);
	const inspection = useSyncExternalStore(
		subscribeInspection,
		() => sessionRef.current?.inspection.snapshot() ?? INSPECTION_INACTIVE,
		() => INSPECTION_INACTIVE
	);
	const inspecting = inspection.phase !== 'inactive';
	// The inspected place's height arrives on its own; the place is shown without waiting for it.
	const subscribeElevation = useCallback(
		(listener: () => void) =>
			status === 'ready'
				? (sessionRef.current?.elevation.subscribe(listener) ?? (() => undefined))
				: () => undefined,
		[status]
	);
	const elevation = useSyncExternalStore(
		subscribeElevation,
		() => sessionRef.current?.elevation.snapshot() ?? TERRAIN_ELEVATION_IDLE,
		() => TERRAIN_ELEVATION_IDLE
	);
	// The context menu belongs to the session too, which closes it with any move of the map.
	const subscribeContextMenu = useCallback(
		(listener: () => void) =>
			status === 'ready'
				? (sessionRef.current?.contextMenu.subscribe(listener) ?? (() => undefined))
				: () => undefined,
		[status]
	);
	const contextMenu = useSyncExternalStore(
		subscribeContextMenu,
		() => sessionRef.current?.contextMenu.snapshot(),
		() => undefined
	);
	const helpContext = useMemo<NavigationHelpContext>(
		() => ({
			kind: 'topo',
			markersHidden: !markersShown,
			nearby: offersNearby,
			surroundings: offersSurroundings,
			measure: true,
			inspect: true,
			oneFinger: offersOneFinger ? oneFinger : undefined,
			fullscreen: fullscreen.supported,
			fullscreenActive: fullscreen.active
		}),
		[
			markersShown,
			offersNearby,
			offersSurroundings,
			offersOneFinger,
			oneFinger,
			fullscreen.supported,
			fullscreen.active
		]
	);

	// A layout effect, so a move to another mountain is covered before the map is painted there.
	useLayoutEffect(() => {
		summitRef.current = summit;
		sessionRef.current?.setSummit(summit);
	}, [summit]);

	useReportMapLoading(status === 'loading', onLoadingChange);

	useEffect(() => {
		unitSystemRef.current = unitSystem;
		sessionRef.current?.setUnitSystem(unitSystem);
	}, [unitSystem]);

	useEffect(() => {
		localeRef.current = locale;
		sessionRef.current?.setLocale(locale);
	}, [locale]);

	// A map left behind by scrolling would keep every finger that lands on it, so the page's own
	// scrolling returns once it is out of sight.
	useEffect(() => {
		const container = containerRef.current;
		if (!oneFinger || !container) {
			return;
		}
		const observer = new IntersectionObserver(([entry]) => {
			if (entry && !entry.isIntersecting) {
				setOneFinger(false);
			}
		});
		observer.observe(container);

		return () => observer.disconnect();
	}, [oneFinger, attempt]);

	useEffect(() => {
		markersShownRef.current = markersShown;
		sessionRef.current?.setSummitShown(markersShown);
	}, [markersShown]);

	useEffect(() => {
		const container = containerRef.current;
		if (!container) {
			return;
		}
		const session = new TopoMapSession({
			container,
			summit: summitRef.current,
			unitSystem: unitSystemRef.current,
			locale: localeRef.current,
			createScene,
			elevationSource,
			onStatus: setStatus
		});
		session.setSummitShown(markersShownRef.current);
		sessionRef.current = session;

		return () => {
			session.dispose();
			sessionRef.current = undefined;
		};
	}, [createScene, elevationSource, attempt]);

	useEffect(() => {
		sessionRef.current?.setOneFingerPan(oneFinger);
	}, [oneFinger, attempt]);

	useEffect(() => {
		sessionRef.current?.setNeighbours(nearby);
	}, [nearby, attempt]);

	// The card is an obstacle the neighbours' marks keep clear of, and it appears, changes size and goes
	// with the measurement or the inspection: a measurement's card is taller once it has a total, with no
	// change of phase, so any change of the measurement places them again. A layout effect, so they are
	// placed again before the card is painted.
	useLayoutEffect(() => {
		if (status === 'ready') {
			sessionRef.current?.overlayChanged();
		}
	}, [status, measurement, inspection.phase, unitSystem, locale]);

	// Starting a tool, or a new measurement, moves focus into its card, where Use map center is: a
	// keyboard reader pans with the arrow keys, then takes the middle of the map from there. Only one
	// card is ever on, so one button ref serves both.
	useEffect(() => {
		if ((measuring || inspecting) && focusMarkCenter.current) {
			focusMarkCenter.current = false;
			markCenterRef.current?.focus();
		}
	}, [measuring, inspecting, measurement.phase]);

	const toggleMeasuring = () => {
		const tool = sessionRef.current?.measurement;
		if (measuring) {
			tool?.stop();
			return;
		}
		focusMarkCenter.current = true;
		tool?.start();
	};
	const newMeasurement = () => {
		focusMarkCenter.current = true;
		sessionRef.current?.measurement.clear();
	};
	const doneMeasuring = () => {
		sessionRef.current?.measurement.stop();
		focusStageControl(measureButtonRef.current);
	};
	const toggleInspecting = () => {
		const tool = sessionRef.current?.inspection;
		if (inspecting) {
			tool?.stop();
			return;
		}
		focusMarkCenter.current = true;
		tool?.start();
	};
	const doneInspecting = () => {
		sessionRef.current?.inspection.stop();
		focusStageControl(inspectButtonRef.current);
	};

	const focusMap = () =>
		containerRef.current?.querySelector('canvas')?.focus({ preventScroll: true });
	const closeContextMenu = (restoreFocus: boolean) => {
		sessionRef.current?.contextMenu.close();
		if (restoreFocus) {
			focusMap();
		}
	};
	const inspectHere = () => {
		sessionRef.current?.inspectHere();
		focusMap();
	};
	const copyHere = () => {
		const place = sessionRef.current?.contextMenu.snapshot()?.place;
		if (place) {
			closeContextMenu(true);
			void copyCoordinates(place);
		}
	};

	const retry = () => {
		setStatus('loading');
		setAttempt((count) => count + 1);
	};
	const ready = status === 'ready';
	const help = <NavigationHelp context={helpContext} onOpenChange={setHelpOpen} />;

	return (
		<div className={styles.map} role="region" aria-label={copy.regionLabel(summit.name)}>
			<div key={attempt} ref={containerRef} className={styles.canvas} />
			{ready && (
				<>
					{markersShown && offersNearby && <TopoNearbyMarkers mountains={nearby} view={view} />}
					<MapCenterCrosshair shown={isPicking(measurement) || inspecting} />
					<TooltipSuppressionProvider value={helpOpen}>
						<div className={controlStyles.navigation}>
							<div
								role="group"
								aria-label={copy.zoomGroup}
								className={buttonStyles.group}
								data-stage-obstacle=""
							>
								<MapButton
									label={copy.zoomIn}
									side="end"
									onPress={() => sessionRef.current?.zoom('in')}
								>
									{ZOOM_IN_GLYPH}
								</MapButton>
								<MapButton
									label={copy.zoomOut}
									side="end"
									onPress={() => sessionRef.current?.zoom('out')}
								>
									{ZOOM_OUT_GLYPH}
								</MapButton>
							</div>
							{!compact && help}
						</div>
						<div
							className={`${controlStyles.toolbar} ${styles.toolbar}`}
							data-stage-obstacle=""
							data-view-controls=""
							data-compact={compact ? '' : undefined}
						>
							<MapButton
								label={copy.reset}
								side="start"
								onPress={() => sessionRef.current?.returnToSummit()}
							>
								{RESET_GLYPH}
							</MapButton>
							<MoreControls folded={compact}>
								{compact && help}
								{offersSurroundings && (
									<MapButton
										label={copy.surroundings}
										side="start"
										onPress={() => sessionRef.current?.viewSurroundings()}
									>
										{SURROUNDINGS_GLYPH}
									</MapButton>
								)}
								<MarkerVisibilityControl
									shown={markerToggle.shown}
									onToggle={markerToggle.onToggle}
								/>
								<div role="group" aria-label={copy.toolsGroup} className={styles.tools}>
									<MeasureControl
										active={measuring}
										onToggle={toggleMeasuring}
										buttonRef={measureButtonRef}
									/>
									<InspectControl
										active={inspecting}
										onToggle={toggleInspecting}
										buttonRef={inspectButtonRef}
									/>
								</div>
								{offersOneFinger && (
									<OneFingerControl
										active={oneFinger}
										onToggle={() => setOneFinger((active) => !active)}
									/>
								)}
								{fullscreen.supported && (
									<FullscreenControl active={fullscreen.active} onToggle={fullscreen.toggle} />
								)}
							</MoreControls>
						</div>
						<MeasurementPanel
							state={measurement}
							markCenterRef={markCenterRef}
							onMarkCenter={() => sessionRef.current?.pickMapCenter()}
							onUndo={() => sessionRef.current?.measurement.undo()}
							onFinish={() => sessionRef.current?.measurement.finish()}
							onClear={() => sessionRef.current?.measurement.clear()}
							onNew={newMeasurement}
							onDone={doneMeasuring}
						/>
						<InspectionPanel
							state={inspection}
							elevation={elevation}
							markCenterRef={markCenterRef}
							onMarkCenter={() => sessionRef.current?.pickMapCenter()}
							onDone={doneInspecting}
						/>
					</TooltipSuppressionProvider>
					{contextMenu && (
						<MapContextMenu
							menu={contextMenu}
							stageRef={containerRef}
							onInspect={inspectHere}
							onCopy={copyHere}
							onClose={closeContextMenu}
						/>
					)}
					<CopyNotice text={copyNotice} />
					{/* Kept mounted while the map is: a live region inserted already filled is not reliably read. */}
					<div role="status" className={buttonStyles.spoken}>
						{measurementAnnouncement(measurement, unitSystem, locale) ||
							inspectionAnnouncement(inspection, elevation, unitSystem, locale)}
					</div>
				</>
			)}
			{status === 'failed' && <TopoFailure onRetry={retry} onExit={onExit} />}
		</div>
	);
}

interface MapButtonProps {
	label: string;
	side: 'start' | 'end';
	onPress: () => void;
	children: ReactNode;
}

function MapButton({ label, side, onPress, children }: MapButtonProps) {
	return (
		<Tooltip text={label} side={side}>
			<button type="button" className={buttonStyles.button} onClick={onPress}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{children}
				</svg>
				<span className={buttonStyles.spoken}>{label}</span>
			</button>
		</Tooltip>
	);
}
