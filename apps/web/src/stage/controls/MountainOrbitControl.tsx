import type { MountainOrbitState } from '../SceneStore';
import { useCopy } from '../../i18n/catalog';
import { STAGE_COPY, type StageCopy } from '../stageCopy';
import { ORBIT_GLYPH, PAUSE_GLYPH } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface MountainOrbitControlProps {
	state: Exclude<MountainOrbitState, 'off'>;
	onToggle: () => void;
}

type OrbitName = 'startOrbit' | 'pauseOrbit' | 'resumeOrbit';

const NAMES: Record<MountainOrbitControlProps['state'], OrbitName> = {
	unavailable: 'startOrbit',
	idle: 'startOrbit',
	orbiting: 'pauseOrbit',
	paused: 'resumeOrbit'
};

function tooltipFor(state: MountainOrbitControlProps['state'], copy: StageCopy): string {
	return state === 'unavailable' ? copy.tooltips.unavailable : copy.tooltips[NAMES[state]];
}

// The ring passes behind the summit, so the glyph reads as a path around one mountain rather than
// the atlas's turning arrow or Reset's crosshair. Like the other toggles, the label names the
// action, and while orbiting the glyph is the plain pause the atlas rotation also uses: the two
// never share a toolbar, and a ring around pause bars reads as a power switch.
export function MountainOrbitControl({ state, onToggle }: MountainOrbitControlProps) {
	const orbiting = state === 'orbiting';
	const copy = useCopy(STAGE_COPY);

	return (
		<Tooltip text={tooltipFor(state, copy)} side="start">
			<button
				type="button"
				className={styles.button}
				disabled={state === 'unavailable'}
				onClick={onToggle}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{orbiting ? PAUSE_GLYPH : ORBIT_GLYPH}
				</svg>
				<span className={styles.spoken}>{copy[NAMES[state]]}</span>
			</button>
		</Tooltip>
	);
}
