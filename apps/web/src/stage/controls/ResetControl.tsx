import { useCopy } from '../../i18n/catalog';
import { STAGE_COPY } from '../stageCopy';
import { RESET_GLYPH } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface ResetControlProps {
	enabled: boolean;
	onReset: () => void;
}

export function ResetControl({ enabled, onReset }: ResetControlProps) {
	const copy = useCopy(STAGE_COPY);
	const tooltip = enabled ? copy.tooltips.resetView : copy.tooltips.unavailable;

	return (
		<Tooltip text={tooltip} side="start">
			<button type="button" className={styles.button} disabled={!enabled} onClick={onReset}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{RESET_GLYPH}
				</svg>
				<span className={styles.spoken}>{copy.resetView}</span>
			</button>
		</Tooltip>
	);
}
