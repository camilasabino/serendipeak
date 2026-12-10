import { ATLAS_MAP_COPY } from '../atlas/map/atlasMapCopy';
import { useCopy } from '../i18n/catalog';
import type { StageMode } from './stageMode';
import styles from './StageModeSwitch.module.css';
import { TOPO_COPY } from './topoCopy';

interface StageModeSwitchProps {
	mode: StageMode;
	onChange: (mode: StageMode) => void;
	/** What the stage shows, which names its views; a mountain unless said. */
	subject?: 'mountain' | 'atlas';
}

// `data-stage-obstacle`: marks laid over the 3D stage keep clear of it, as of the stage's controls.
export function StageModeSwitch({ mode, onChange, subject = 'mountain' }: StageModeSwitchProps) {
	const copy = useCopy(TOPO_COPY);
	const atlas = useCopy(ATLAS_MAP_COPY);
	// The same two views everywhere; the atlas's three-dimensional one is a globe.
	const terrain =
		subject === 'atlas'
			? { text: atlas.globeModeText, label: atlas.globeModeLabel }
			: { text: copy.terrainModeText, label: copy.terrainModeLabel };
	const options: readonly { mode: StageMode; text: string; label: string }[] = [
		{ mode: 'terrain', ...terrain },
		{ mode: 'topo', text: copy.topoModeText, label: copy.topoModeLabel }
	];

	return (
		<div
			className={styles.group}
			role="group"
			aria-label={copy.stageViewGroup}
			data-stage-obstacle=""
		>
			{options.map((option) => (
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
