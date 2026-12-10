import { useCopy } from '../../i18n/catalog';
import { STAGE_COPY } from '../stageCopy';
import { fullscreenGlyph } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface FullscreenControlProps {
	active: boolean;
	onToggle: () => void;
}

export function FullscreenControl({ active, onToggle }: FullscreenControlProps) {
	const copy = useCopy(STAGE_COPY);
	const tooltip = active ? copy.tooltips.exitFullscreen : copy.tooltips.enterFullscreen;

	return (
		<Tooltip text={tooltip} side="start">
			<button type="button" className={styles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{fullscreenGlyph(active)}
				</svg>
				<span className={styles.spoken}>{active ? copy.exitFullscreen : copy.enterFullscreen}</span>
			</button>
		</Tooltip>
	);
}
