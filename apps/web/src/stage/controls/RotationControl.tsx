import { useCopy } from '../../i18n/catalog';
import { STAGE_COPY } from '../stageCopy';
import { PAUSE_GLYPH, ROTATE_GLYPH } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface RotationControlProps {
	rotating: boolean;
	onToggle: () => void;
}

// The pause the ambient orbit needs as motion that starts by itself and keeps going.
export function RotationControl({ rotating, onToggle }: RotationControlProps) {
	const copy = useCopy(STAGE_COPY);
	const tooltip = rotating ? copy.tooltips.pauseRotation : copy.tooltips.resumeRotation;

	return (
		<Tooltip text={tooltip} side="start">
			<button type="button" className={styles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{rotating ? PAUSE_GLYPH : ROTATE_GLYPH}
				</svg>
				<span className={styles.spoken}>{rotating ? copy.pauseRotation : copy.resumeRotation}</span>
			</button>
		</Tooltip>
	);
}
