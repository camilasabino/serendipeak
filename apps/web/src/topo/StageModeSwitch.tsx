import { ATLAS_GLOBE_MODE_LABEL, ATLAS_GLOBE_MODE_TEXT } from '../atlas/map/atlasMapCopy';
import type { StageMode } from './stageMode';
import styles from './StageModeSwitch.module.css';
import {
	STAGE_MODE_GROUP_LABEL,
	TERRAIN_MODE_LABEL,
	TERRAIN_MODE_TEXT,
	TOPO_MODE_LABEL,
	TOPO_MODE_TEXT
} from './topoCopy';

type Option = { mode: StageMode; text: string; label: string };

const TOPO_OPTION: Option = { mode: 'topo', text: TOPO_MODE_TEXT, label: TOPO_MODE_LABEL };

// The same two views everywhere; the atlas's three-dimensional one is a globe.
const OPTIONS: Record<'mountain' | 'atlas', readonly Option[]> = {
	mountain: [{ mode: 'terrain', text: TERRAIN_MODE_TEXT, label: TERRAIN_MODE_LABEL }, TOPO_OPTION],
	atlas: [
		{ mode: 'terrain', text: ATLAS_GLOBE_MODE_TEXT, label: ATLAS_GLOBE_MODE_LABEL },
		TOPO_OPTION
	]
};

interface StageModeSwitchProps {
	mode: StageMode;
	onChange: (mode: StageMode) => void;
	/** What the stage shows, which names its views; a mountain unless said. */
	subject?: 'mountain' | 'atlas';
}

// `data-stage-obstacle`: marks laid over the 3D stage keep clear of it, as of the stage's controls.
export function StageModeSwitch({ mode, onChange, subject = 'mountain' }: StageModeSwitchProps) {
	return (
		<div
			className={styles.group}
			role="group"
			aria-label={STAGE_MODE_GROUP_LABEL}
			data-stage-obstacle=""
		>
			{OPTIONS[subject].map((option) => (
				<button
					key={option.mode}
					type="button"
					className={styles.option}
					aria-pressed={mode === option.mode}
					aria-label={option.label}
					onClick={() => onChange(option.mode)}
				>
					{option.text}
				</button>
			))}
		</div>
	);
}
