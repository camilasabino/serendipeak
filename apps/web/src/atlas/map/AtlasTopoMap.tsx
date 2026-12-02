import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RESET_GLYPH, ZOOM_IN_GLYPH, ZOOM_OUT_GLYPH } from '../../stage/controls/controlGlyphs';
import { FullscreenControl } from '../../stage/controls/FullscreenControl';
import { MarkerVisibilityControl } from '../../stage/controls/MarkerVisibilityControl';
import { NavigationHelp } from '../../stage/controls/NavigationHelp';
import buttonStyles from '../../stage/controls/StageButton.module.css';
import type { MarkerToggle } from '../../stage/controls/StageControls';
import controlStyles from '../../stage/controls/StageControls.module.css';
import { Tooltip, TooltipSuppressionProvider } from '../../stage/controls/Tooltip';
import type { AtlasMarker } from '../../stage/globe/atlasMarkers';
import type { NavigationHelpContext } from '../../stage/stageCopy';
import type { StageFullscreen } from '../../stage/useStageFullscreen';
import { OneFingerControl } from '../../topo/OneFingerControl';
import { useTouchScrollsPage } from '../../topo/pageScroll';
import {
	TOPO_LOADING_MESSAGE,
	TOPO_ZOOM_GROUP_LABEL,
	TOPO_ZOOM_IN_LABEL,
	TOPO_ZOOM_OUT_LABEL
} from '../../topo/topoCopy';
import { TopoFailure } from '../../topo/TopoFailure';
import styles from '../../topo/TopoMap.module.css';
import type { TopoMapStatus } from '../../topo/TopoMapSession';
import { useUnitSystem } from '../../units/UnitPreferenceContext';
import { MarkerChooser } from '../MarkerChooser';
import type { MarkerActivationState } from '../useMarkerActivation';
import {
	ATLAS_MAP_EXIT_LABEL,
	ATLAS_MAP_FAILURE_HINT,
	ATLAS_MAP_REGION_LABEL,
	ATLAS_MAP_RESET_LABEL
} from './atlasMapCopy';
import type { AtlasFraming, AtlasMapMemory } from './atlasMapPolicy';
import type { CreateAtlasMapScene } from './AtlasMapScene';
import { AtlasMapSession } from './AtlasMapSession';
import type { MarkerEmphasis } from './MarkerEmphasis';

export interface AtlasTopoMapProps {
	/** The mountains the filters leave; none while the reader has hidden the markers. */
	markers: readonly AtlasMarker[];
	framing: AtlasFraming;
	/** Where the map was left, held by the page so it outlives this one. */
	memory: AtlasMapMemory;
	/** The mountain the list points at. */
	emphasis: MarkerEmphasis;
	/** The stage's one switch for its markers, shared with the globe. */
	markerToggle: MarkerToggle;
	/** The stage's one fullscreen, shared with the globe. */
	fullscreen: StageFullscreen;
	/** What a press on a marker does, as on the globe. */
	activation: MarkerActivationState;
	/** Leaves the map for the globe. */
	onExit: () => void;
}

interface AtlasTopoMapViewProps extends AtlasTopoMapProps {
	createScene: CreateAtlasMapScene;
}

/**
 * The atlas on a topographic map, inside the stage. Each attempt is one session over the same
 * container: Try again after a failure starts a new one, and unmounting disposes of it. Its controls
 * are the stage's, in the same places, less what only a globe or a single mountain has.
 */
export function AtlasTopoMap({
	markers,
	framing,
	memory,
	emphasis,
	markerToggle,
	fullscreen,
	activation,
	onExit,
	createScene
}: AtlasTopoMapViewProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const sessionRef = useRef<AtlasMapSession | undefined>(undefined);
	const unitSystem = useUnitSystem();
	const [status, setStatus] = useState<TopoMapStatus>('loading');
	const [attempt, setAttempt] = useState(0);
	const [helpOpen, setHelpOpen] = useState(false);
	const [oneFinger, setOneFinger] = useState(false);
	const { choice, activate, dismiss } = activation;
	// Read when a session starts and when the scene reports, so neither rebuilds the map.
	const latest = useRef({ markers, framing, unitSystem, activate, dismiss });
	const offersOneFinger = useTouchScrollsPage() && !fullscreen.active;
	if (oneFinger && !offersOneFinger) {
		setOneFinger(false);
	}
	const markersHidden = !markerToggle.shown;
	const helpContext = useMemo<NavigationHelpContext>(
		() => ({
			kind: 'atlas-map',
			markersHidden,
			oneFinger: offersOneFinger ? oneFinger : undefined,
			fullscreen: fullscreen.supported,
			fullscreenActive: fullscreen.active
		}),
		[markersHidden, offersOneFinger, oneFinger, fullscreen.supported, fullscreen.active]
	);

	useEffect(() => {
		latest.current = { markers, framing, unitSystem, activate, dismiss };
	}, [markers, framing, unitSystem, activate, dismiss]);

	useEffect(() => {
		const container = containerRef.current;
		if (!container) {
			return;
		}
		const session = new AtlasMapSession({
			container,
			createScene,
			memory,
			framing: latest.current.framing,
			markers: latest.current.markers,
			unitSystem: latest.current.unitSystem,
			onStatus: setStatus,
			onActivate: (pressed) => latest.current.activate(pressed),
			onViewChange: () => latest.current.dismiss()
		});
		sessionRef.current = session;
		const unsubscribe = emphasis.subscribe((slug) => session.highlight(slug));

		return () => {
			unsubscribe();
			session.dispose();
			sessionRef.current = undefined;
		};
	}, [createScene, memory, emphasis, attempt]);

	useEffect(() => {
		sessionRef.current?.setMarkers(markers);
	}, [markers]);

	useEffect(() => {
		sessionRef.current?.setFraming(framing);
	}, [framing]);

	useEffect(() => {
		sessionRef.current?.setUnitSystem(unitSystem);
	}, [unitSystem]);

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
		sessionRef.current?.setOneFingerPan(oneFinger);
	}, [oneFinger, attempt]);

	const retry = () => {
		setStatus('loading');
		setAttempt((count) => count + 1);
	};

	return (
		<div className={styles.map} role="region" aria-label={ATLAS_MAP_REGION_LABEL}>
			<div key={attempt} ref={containerRef} className={styles.canvas} />
			{status === 'ready' && (
				<>
					<TooltipSuppressionProvider value={helpOpen}>
						<div className={controlStyles.navigation}>
							<div
								role="group"
								aria-label={TOPO_ZOOM_GROUP_LABEL}
								className={buttonStyles.group}
								data-stage-obstacle=""
							>
								<MapButton
									label={TOPO_ZOOM_IN_LABEL}
									side="end"
									onPress={() => sessionRef.current?.zoom('in')}
								>
									{ZOOM_IN_GLYPH}
								</MapButton>
								<MapButton
									label={TOPO_ZOOM_OUT_LABEL}
									side="end"
									onPress={() => sessionRef.current?.zoom('out')}
								>
									{ZOOM_OUT_GLYPH}
								</MapButton>
							</div>
							<NavigationHelp context={helpContext} onOpenChange={setHelpOpen} />
						</div>
						<div className={`${controlStyles.toolbar} ${styles.toolbar}`} data-stage-obstacle="">
							<MapButton
								label={ATLAS_MAP_RESET_LABEL}
								side="start"
								onPress={() => sessionRef.current?.reset()}
							>
								{RESET_GLYPH}
							</MapButton>
							<MarkerVisibilityControl
								shown={markerToggle.shown}
								onToggle={markerToggle.onToggle}
							/>
							{offersOneFinger && (
								<OneFingerControl
									active={oneFinger}
									onToggle={() => setOneFinger((active) => !active)}
								/>
							)}
							{fullscreen.supported && (
								<FullscreenControl active={fullscreen.active} onToggle={fullscreen.toggle} />
							)}
						</div>
					</TooltipSuppressionProvider>
					{choice && <MarkerChooser choice={choice} onClose={dismiss} />}
				</>
			)}
			{status === 'failed' ? (
				<TopoFailure
					onRetry={retry}
					onExit={onExit}
					hint={ATLAS_MAP_FAILURE_HINT}
					exitLabel={ATLAS_MAP_EXIT_LABEL}
				/>
			) : (
				// Kept mounted until a failure: a live region inserted already filled is not reliably read.
				<div role="status" className={status === 'loading' ? styles.loading : undefined}>
					{status === 'loading' && <p>{TOPO_LOADING_MESSAGE}</p>}
				</div>
			)}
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
