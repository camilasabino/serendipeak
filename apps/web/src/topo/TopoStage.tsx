import { useMemo } from 'react';
import type { Mountain } from '../api/contract';
import { formatElevation } from '../formatElevation';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import type { MarkerToggle } from '../stage/controls/StageControls';
import type { StageFullscreen } from '../stage/useStageFullscreen';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import type { UnitSystem } from '../units/unitSystem';
import { LazyTopoMap } from './LazyTopoMap';
import type { StageMode } from './stageMode';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { useLocale } from '../i18n/LocaleContext';
import { StageModeSwitch } from './StageModeSwitch';
import { TopoBoundary } from './TopoBoundary';
import { TopoMapCover } from './TopoMapCover';
import type { TopoSummit } from './TopoMapScene';
import styles from './TopoStage.module.css';

export function topoSummitOf(
	mountain: Mountain,
	system: UnitSystem,
	locale: Locale = DEFAULT_LOCALE
): TopoSummit {
	return {
		name: mountain.name,
		latitude: mountain.coordinates.latitude,
		longitude: mountain.coordinates.longitude,
		elevationText: formatElevation(mountain.elevationMeters, system, locale)
	};
}

interface TopoStageProps {
	mountain: Mountain;
	/** Its neighbours, the same the 3D stage points to. */
	nearby: readonly NearbyMountain[];
	mode: StageMode;
	onModeChange: (mode: StageMode) => void;
	markerToggle: MarkerToggle;
	fullscreen: StageFullscreen;
}

/**
 * The mountain's alternative to the 3D stage, laid over it: the switch between the two, and the map
 * while it is chosen. Independent of the 3D scene's state, so the map can be reached while the globe
 * is still loading or has failed, and a map that fails leaves the globe untouched. The markers
 * switch and fullscreen are the stage's, so either view keeps what the other set.
 */
export function TopoStage({
	mountain,
	nearby,
	mode,
	onModeChange,
	markerToggle,
	fullscreen
}: TopoStageProps) {
	const system = useUnitSystem();
	const locale = useLocale();
	const summit = useMemo(() => topoSummitOf(mountain, system, locale), [mountain, system, locale]);
	const exit = () => onModeChange('terrain');

	return (
		<>
			<StageModeSwitch mode={mode} onChange={onModeChange} />
			{mode === 'topo' && (
				<div className={styles.layer}>
					<TopoBoundary onExit={exit}>
						<TopoMapCover>
							{(onLoadingChange) => (
								<LazyTopoMap
									summit={summit}
									nearby={nearby}
									markerToggle={markerToggle}
									fullscreen={fullscreen}
									onExit={exit}
									onLoadingChange={onLoadingChange}
								/>
							)}
						</TopoMapCover>
					</TopoBoundary>
				</div>
			)}
		</>
	);
}
