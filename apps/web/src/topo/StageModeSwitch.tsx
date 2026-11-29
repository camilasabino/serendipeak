import type { StageMode } from './stageMode';
import styles from './StageModeSwitch.module.css';
import {
	STAGE_MODE_GROUP_LABEL,
	TERRAIN_MODE_LABEL,
	TERRAIN_MODE_TEXT,
	TOPO_MODE_LABEL,
	TOPO_MODE_TEXT
} from './topoCopy';

const OPTIONS: readonly { mode: StageMode; text: string; label: string }[] = [
	{ mode: 'terrain', text: TERRAIN_MODE_TEXT, label: TERRAIN_MODE_LABEL },
	{ mode: 'topo', text: TOPO_MODE_TEXT, label: TOPO_MODE_LABEL }
];

interface StageModeSwitchProps {
	mode: StageMode;
	onChange: (mode: StageMode) => void;
}

// `data-stage-obstacle`: marks laid over the 3D stage keep clear of it, as of the stage's controls.
export function StageModeSwitch({ mode, onChange }: StageModeSwitchProps) {
	return (
		<div
			className={styles.group}
			role="group"
			aria-label={STAGE_MODE_GROUP_LABEL}
			data-stage-obstacle=""
		>
			{OPTIONS.map((option) => (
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
