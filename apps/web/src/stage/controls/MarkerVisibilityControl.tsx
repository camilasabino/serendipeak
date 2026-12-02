import {
	HIDE_MARKERS_LABEL,
	HIDE_MARKERS_TOOLTIP,
	SHOW_MARKERS_LABEL,
	SHOW_MARKERS_TOOLTIP
} from '../stageCopy';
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
	return (
		<Tooltip text={shown ? HIDE_MARKERS_TOOLTIP : SHOW_MARKERS_TOOLTIP} side="start">
			<button type="button" className={styles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{markersGlyph(shown)}
				</svg>
				<span className={styles.spoken}>{shown ? HIDE_MARKERS_LABEL : SHOW_MARKERS_LABEL}</span>
			</button>
		</Tooltip>
	);
}
