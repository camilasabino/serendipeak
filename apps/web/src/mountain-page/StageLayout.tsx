import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MountainIndexEntry } from '../api/contract';
import { useLocale } from '../i18n/LocaleContext';
import { ATLAS_COPY } from '../atlas/atlasCopy';
import { AtlasViewProvider, useAtlasBrowse } from '../atlas/AtlasViewContext';
import { AtlasViewStore } from '../atlas/AtlasViewStore';
import { AtlasMapMemory, type AtlasFraming } from '../atlas/map/atlasMapPolicy';
import { AtlasTopoStage } from '../atlas/map/AtlasTopoStage';
import { MarkerEmphasis } from '../atlas/map/MarkerEmphasis';
import { MarkerChooser } from '../atlas/MarkerChooser';
import { MarkerHighlightProvider, type MarkerHighlight } from '../atlas/MarkerHighlightContext';
import { OpenContinentsProvider } from '../atlas/OpenContinentsContext';
import { toAtlasMarkers } from '../atlas/toAtlasMarkers';
import { atlasScope, toAtlasView } from '../atlas/toAtlasView';
import { useMarkerActivation } from '../atlas/useMarkerActivation';
import type { MarkerToggle } from '../stage/controls/StageControls';
import type { AtlasMarker } from '../stage/globe/atlasMarkers';
import type { StageController } from '../stage/MountainScene';
import { StageMountainProvider } from '../shell/StageMountainContext';
import { SceneStore } from '../stage/SceneStore';
import { StageBoundary } from '../stage/StageBoundary';
import { useTransitionCoordinator } from '../stage/TransitionCoordinatorContext';
import { useStageFullscreen } from '../stage/useStageFullscreen';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { NearbyIndicators, sightedSummitsOf } from '../nearby/NearbyIndicators';
import { SightingFeed } from '../nearby/SightingFeed';
import { ReloadedViewScript } from '../topo/ReloadedViewScript';
import { useStageMode, type StageMode } from '../topo/stageMode';
import { TOPO_COPY } from '../topo/topoCopy';
import { TopoStage } from '../topo/TopoStage';
import { useMapLoading } from '../topo/useMapLoading';
import { useOnUnitSystemChange } from '../units/UnitPreferenceContext';
import { DetailsToggle } from './DetailsToggle';
import { LazyMountainScene } from './LazyMountainScene';
import { revealLabel } from './pageCopy';
import { mountainOf, type StageModel } from './pageModel';
import { toSceneTarget } from './sceneTarget';
import styles from './StageLayout.module.css';
import { StageShell } from './StageShell';
import { StageTitle } from './StageTitle';
import { useStackedSheet } from './useStackedSheet';

const NO_MOUNTAINS: readonly MountainIndexEntry[] = [];
const NO_NEARBY: readonly NearbyMountain[] = [];
const NO_MARKERS: readonly AtlasMarker[] = [];

interface StageLayoutProps {
	model: StageModel;
	/** The presented mountain's neighbours, as the page's props carry them. */
	nearby?: readonly NearbyMountain[];
	/** Whether the details sheet is closed, which the shell lays out; the stage only shows the control. */
	detailsCollapsed?: boolean;
	/** Offers the edge control, for the sheet this page has beside the stage. */
	onDetailsToggle?: () => void;
	detailsExpanded?: boolean;
	/** Offers to widen the sheet, where the sheet has a wider layout. */
	onDetailsWidthToggle?: () => void;
	children: ReactNode;
}

/**
 * The layout of every page built around the 3D stage. AppFrame renders it at one tree position
 * for each of them, so React keeps this instance, and with it the one Cesium Viewer, across client
 * navigation between the daily page, mountain pages and the atlas.
 *
 * It also holds the one choice between the 3D view and the topographic map, so the reader keeps
 * exploring the same way from the atlas to a mountain and back.
 *
 * A mountain page presents its mountain. The atlas presents none: entering it lets go of the
 * mountain shown before and flies to the overview, however it was reached. Only the atlas draws
 * its mountains on the globe, from the same index its list was rendered with, and a press on one
 * opens its page like its link in the list. The reader's filters live here too, so the list and
 * the globe draw the same mountains and a visit to a mountain page leaves them as they were. So does
 * whether the globe draws markers at all, the atlas's and a mountain's summit alike: a presentation
 * choice kept apart from the filters, from the camera framing and from the page, so hiding takes
 * the markers away without touching the list, the mountain presented or the details panel.
 */
export function StageLayout({
	model,
	nearby = NO_NEARBY,
	detailsCollapsed = false,
	onDetailsToggle,
	detailsExpanded = false,
	onDetailsWidthToggle,
	children
}: StageLayoutProps) {
	const coordinator = useTransitionCoordinator();
	const locale = useLocale();
	const [store] = useState(() => new SceneStore());
	const [openContinents] = useState(() => new Set<string>());
	const [atlasView] = useState(() => new AtlasViewStore());
	const controller = useRef<StageController>(null);
	const [atlasMapMemory] = useState(() => new AtlasMapMemory());
	const [emphasis] = useState(() => new MarkerEmphasis());
	// The whole stage fills the screen, the map and its switch with the globe, so a reader can change
	// views without leaving fullscreen; both views' controls drive this one state.
	const stageRef = useRef<HTMLDivElement>(null);
	const fullscreen = useStageFullscreen(stageRef);
	// Bound to whichever scene the stage hosts now; before the scene exists, or while it is being
	// rebuilt, an emphasis is simply not drawn. The map reads the same one while it is shown.
	const [markerHighlight] = useState<MarkerHighlight>(() => ({
		highlight: (slug) => {
			controller.current?.highlightMarker(slug);
			emphasis.set(slug);
		}
	}));
	// Elevation bands are native to a unit, so the reader's own switch clears them wherever they are.
	useOnUnitSystemChange(() => atlasView.clearElevationForUnits());
	const onAtlas = model.kind === 'atlas';
	const isDaily = model.kind === 'daily';
	const stacked = useStackedSheet();
	const presented = onAtlas ? undefined : mountainOf(model);
	const target = presented && toSceneTarget(presented);
	const [stageMode, setStageMode] = useStageMode();
	const onTopo = stageMode === 'topo';
	const mapLoading = useMapLoading();
	// The coordinator outlives this layout, so leaving it must not leave the stage marked hidden.
	useEffect(() => {
		coordinator.setStageHidden(stageMode === 'topo');
		return () => coordinator.setStageHidden(false);
	}, [coordinator, stageMode]);
	const mountains = onAtlas ? model.mountains : NO_MOUNTAINS;
	const { matches, view } = useAtlasBrowse(atlasView, mountains);
	// The scene reconciles the markers it holds with these, so a mountain the filters leave out is
	// removed and one they let back in is drawn again, on the same Viewer and from the same camera.
	const markers = useMemo(
		() => (onAtlas ? toAtlasMarkers(matches) : undefined),
		[onAtlas, matches]
	);
	// The geographic filters, else the continent the reader is in, decide where the camera rests; the
	// stage moves it only when the places they frame change, so a new elevation band, a sort order or
	// a switch between a continent's mountains and ranges never does.
	const { filters, continent } = view;
	const atlas = useMemo(
		() => (onAtlas ? toAtlasView({ filters, continent }, mountains, matches) : undefined),
		[onAtlas, filters, continent, mountains, matches]
	);
	// The map follows the same framing as the globe, told apart by the geographic choices behind it.
	const atlasFraming = useMemo<AtlasFraming | undefined>(
		() => atlas && { scope: atlasScope({ filters, continent }), view: atlas },
		[atlas, filters, continent]
	);
	const [markersHidden, setMarkersHidden] = useState(false);
	const toggleMarkers = useCallback(() => setMarkersHidden((hidden) => !hidden), []);
	// One preference for every marker on the globe, reaching the scene by the path each kind already
	// has. The scene treats no atlas markers as nothing drawn, heard or hit, so hiding only changes
	// what the filtered set is handed on as; the summit marker is told whether it may be drawn, and
	// stays presented while it is not.
	const drawnMarkers = markersHidden ? undefined : markers;
	const markerToggle = useMemo<MarkerToggle>(
		() => ({ shown: !markersHidden, onToggle: toggleMarkers }),
		[markersHidden, toggleMarkers]
	);
	const activation = useMarkerActivation(drawnMarkers);
	const { choice, activate, dismiss } = activation;
	// Neither view keeps what was open or emphasized on the other.
	const changeStageMode = useCallback(
		(mode: StageMode) => {
			dismiss();
			markerHighlight.highlight(undefined);
			setStageMode(mode);
		},
		[dismiss, markerHighlight, setStageMode]
	);
	// The same neighbours the details panel lists, pointed to from the stage while a mountain is
	// presented. Hiding markers hides these too: they are the stage's marks for other mountains.
	const [sightings] = useState(() => new SightingFeed());
	const pointedNearby = onAtlas || markersHidden ? NO_NEARBY : nearby;
	const nearbySummits = useMemo(() => sightedSummitsOf(pointedNearby), [pointedNearby]);

	return (
		<OpenContinentsProvider value={openContinents}>
			<AtlasViewProvider value={atlasView}>
				<MarkerHighlightProvider value={markerHighlight}>
					<main
						className={`${styles.layout} ${onAtlas ? styles.atlas : styles.mountain}`}
						data-today={isDaily ? '' : undefined}
						// Where the stage signs the mountain's name, the sheet beside it leaves it out.
						data-signed-stage={isDaily && !onTopo ? '' : undefined}
					>
						{children}
						<StageMountainProvider value={presented}>
							<StageShell
								ref={stageRef}
								store={store}
								label={
									onTopo
										? TOPO_COPY[locale].loading
										: onAtlas
											? ATLAS_COPY[locale].stageLabel
											: revealLabel(isDaily, locale)
								}
								captioned={isDaily}
								className={styles.stage}
								title={
									isDaily &&
									!stacked &&
									presented && (
										<StageTitle
											mountain={presented}
											onTerrain={!onTopo}
											sheetClosed={detailsCollapsed}
										/>
									)
								}
								view={stageMode}
								mapPending={mapLoading.pending}
								// Fullscreen has no sheet beside it to open or close.
								edge={
									onDetailsToggle &&
									!fullscreen.active && (
										<DetailsToggle
											context={onAtlas ? 'atlas' : 'mountain'}
											collapsed={detailsCollapsed}
											onToggle={onDetailsToggle}
											expanded={detailsExpanded}
											onWidthToggle={onDetailsWidthToggle}
										/>
									)
								}
								overlay={
									presented ? (
										<TopoStage
											mountain={presented}
											nearby={nearby}
											mode={stageMode}
											onModeChange={changeStageMode}
											markerToggle={markerToggle}
											fullscreen={fullscreen}
											loading={mapLoading}
										/>
									) : (
										atlasFraming && (
											<AtlasTopoStage
												mode={stageMode}
												onModeChange={changeStageMode}
												markers={drawnMarkers ?? NO_MARKERS}
												framing={atlasFraming}
												memory={atlasMapMemory}
												emphasis={emphasis}
												markerToggle={markerToggle}
												fullscreen={fullscreen}
												activation={activation}
												loading={mapLoading}
											/>
										)
									)
								}
							>
								<StageBoundary store={store}>
									<LazyMountainScene
										store={store}
										target={target}
										atlas={atlas}
										markers={drawnMarkers}
										summitMarkerVisible={!markersHidden}
										markerToggle={markerToggle}
										covered={onTopo}
										fullscreen={fullscreen}
										mountainOrbit
										pointInfo={!onTopo}
										nearbySummits={nearbySummits}
										onSightings={sightings.publish}
										observer={coordinator}
										controllerRef={controller}
										onMarkerActivate={onAtlas ? activate : undefined}
										onStageResize={dismiss}
									>
										{choice && !onTopo && <MarkerChooser choice={choice} onClose={dismiss} />}
										{pointedNearby.length > 0 && (
											<NearbyIndicators mountains={pointedNearby} sightings={sightings} />
										)}
									</LazyMountainScene>
								</StageBoundary>
							</StageShell>
							<ReloadedViewScript />
						</StageMountainProvider>
					</main>
				</MarkerHighlightProvider>
			</AtlasViewProvider>
		</OpenContinentsProvider>
	);
}
