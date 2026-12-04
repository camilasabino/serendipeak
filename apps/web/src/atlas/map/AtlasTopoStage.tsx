import type { StageMode } from '../../topo/stageMode';
import { StageModeSwitch } from '../../topo/StageModeSwitch';
import { TopoBoundary } from '../../topo/TopoBoundary';
import { TopoMapCover } from '../../topo/TopoMapCover';
import styles from '../../topo/TopoStage.module.css';
import { ATLAS_MAP_EXIT_LABEL, ATLAS_MAP_FAILURE_HINT } from './atlasMapCopy';
import type { AtlasTopoMapProps } from './AtlasTopoMap';
import { LazyAtlasMap } from './LazyAtlasMap';

type AtlasTopoStageProps = Omit<AtlasTopoMapProps, 'onExit' | 'onLoadingChange'> & {
	mode: StageMode;
	onModeChange: (mode: StageMode) => void;
};

/**
 * The atlas's alternative to the globe, laid over it: the switch between the two, and the map while
 * it is chosen. Independent of the globe's state, and a map that fails leaves the globe untouched.
 */
export function AtlasTopoStage({ mode, onModeChange, ...map }: AtlasTopoStageProps) {
	const exit = () => onModeChange('terrain');

	return (
		<>
			<StageModeSwitch subject="atlas" mode={mode} onChange={onModeChange} />
			{mode === 'topo' && (
				<div className={styles.layer}>
					<TopoBoundary
						onExit={exit}
						hint={ATLAS_MAP_FAILURE_HINT}
						exitLabel={ATLAS_MAP_EXIT_LABEL}
					>
						<TopoMapCover>
							{(onLoadingChange) => (
								<LazyAtlasMap {...map} onExit={exit} onLoadingChange={onLoadingChange} />
							)}
						</TopoMapCover>
					</TopoBoundary>
				</div>
			)}
		</>
	);
}
