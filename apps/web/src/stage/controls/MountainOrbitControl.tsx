import type { MountainOrbitState } from '../SceneStore';
import {
	PAUSE_MOUNTAIN_ORBIT_LABEL,
	PAUSE_MOUNTAIN_ORBIT_TOOLTIP,
	RESUME_MOUNTAIN_ORBIT_LABEL,
	RESUME_MOUNTAIN_ORBIT_TOOLTIP,
	START_MOUNTAIN_ORBIT_LABEL,
	START_MOUNTAIN_ORBIT_TOOLTIP,
	TOOLTIP_UNAVAILABLE
} from '../stageCopy';
import { ORBIT_GLYPH, PAUSE_GLYPH } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface MountainOrbitControlProps {
	state: Exclude<MountainOrbitState, 'off'>;
	onToggle: () => void;
}

const LABELS: Record<MountainOrbitControlProps['state'], string> = {
	unavailable: START_MOUNTAIN_ORBIT_LABEL,
	idle: START_MOUNTAIN_ORBIT_LABEL,
	orbiting: PAUSE_MOUNTAIN_ORBIT_LABEL,
	paused: RESUME_MOUNTAIN_ORBIT_LABEL
};

const TOOLTIPS: Record<MountainOrbitControlProps['state'], string> = {
	unavailable: TOOLTIP_UNAVAILABLE,
	idle: START_MOUNTAIN_ORBIT_TOOLTIP,
	orbiting: PAUSE_MOUNTAIN_ORBIT_TOOLTIP,
	paused: RESUME_MOUNTAIN_ORBIT_TOOLTIP
};

// The ring passes behind the summit, so the glyph reads as a path around one mountain rather than
// the atlas's turning arrow or Reset's crosshair. Like the other toggles, the label names the
// action, and while orbiting the glyph is the plain pause the atlas rotation also uses: the two
// never share a toolbar, and a ring around pause bars reads as a power switch.
export function MountainOrbitControl({ state, onToggle }: MountainOrbitControlProps) {
	const orbiting = state === 'orbiting';

	return (
		<Tooltip text={TOOLTIPS[state]} side="start">
			<button
				type="button"
				className={styles.button}
				disabled={state === 'unavailable'}
				onClick={onToggle}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{orbiting ? PAUSE_GLYPH : ORBIT_GLYPH}
				</svg>
				<span className={styles.spoken}>{LABELS[state]}</span>
			</button>
		</Tooltip>
	);
}
