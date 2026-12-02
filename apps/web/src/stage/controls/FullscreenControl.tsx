import {
	ENTER_FULLSCREEN_LABEL,
	ENTER_FULLSCREEN_TOOLTIP,
	EXIT_FULLSCREEN_LABEL,
	EXIT_FULLSCREEN_TOOLTIP
} from '../stageCopy';
import { fullscreenGlyph } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface FullscreenControlProps {
	active: boolean;
	onToggle: () => void;
}

export function FullscreenControl({ active, onToggle }: FullscreenControlProps) {
	return (
		<Tooltip text={active ? EXIT_FULLSCREEN_TOOLTIP : ENTER_FULLSCREEN_TOOLTIP} side="start">
			<button type="button" className={styles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{fullscreenGlyph(active)}
				</svg>
				<span className={styles.spoken}>
					{active ? EXIT_FULLSCREEN_LABEL : ENTER_FULLSCREEN_LABEL}
				</span>
			</button>
		</Tooltip>
	);
}
