import { useCopy } from '../../i18n/catalog';
import { STAGE_COPY } from '../stageCopy';
import { markersGlyph } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface MarkerVisibilityControlProps {
	shown: boolean;
	onToggle: () => void;
}

// The label names the action and flips with the state, as the rotation and fullscreen controls do,
// so no pressed state is exposed on top of it. The glyph shows the state instead: a pin that is
// struck through says why the globe is bare.
export function MarkerVisibilityControl({ shown, onToggle }: MarkerVisibilityControlProps) {
	const copy = useCopy(STAGE_COPY);
	const tooltip = shown ? copy.tooltips.hideMarkers : copy.tooltips.showMarkers;

	return (
		<Tooltip text={tooltip} side="start">
			<button type="button" className={styles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{markersGlyph(shown)}
				</svg>
				<span className={styles.spoken}>{shown ? copy.hideMarkers : copy.showMarkers}</span>
			</button>
		</Tooltip>
	);
}
