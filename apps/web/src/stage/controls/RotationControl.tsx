import {
	PAUSE_ROTATION_LABEL,
	PAUSE_ROTATION_TOOLTIP,
	RESUME_ROTATION_LABEL,
	RESUME_ROTATION_TOOLTIP
} from '../stageCopy';
import { PAUSE_GLYPH, ROTATE_GLYPH } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface RotationControlProps {
	rotating: boolean;
	onToggle: () => void;
}

// The pause the ambient orbit needs as motion that starts by itself and keeps going.
export function RotationControl({ rotating, onToggle }: RotationControlProps) {
	return (
		<Tooltip text={rotating ? PAUSE_ROTATION_TOOLTIP : RESUME_ROTATION_TOOLTIP} side="start">
			<button type="button" className={styles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{rotating ? PAUSE_GLYPH : ROTATE_GLYPH}
				</svg>
				<span className={styles.spoken}>
					{rotating ? PAUSE_ROTATION_LABEL : RESUME_ROTATION_LABEL}
				</span>
			</button>
		</Tooltip>
	);
}
