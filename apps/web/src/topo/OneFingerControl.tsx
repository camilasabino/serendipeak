import { useCopy } from '../i18n/catalog';
import { oneFingerGlyph } from '../stage/controls/controlGlyphs';
import buttonStyles from '../stage/controls/StageButton.module.css';
import { Tooltip } from '../stage/controls/Tooltip';
import { TOPO_COPY } from './topoCopy';

interface OneFingerControlProps {
	/** Whether one finger moves the map now. */
	active: boolean;
	onToggle: () => void;
}

// The label names the action and flips with the state, as the stage's other toggles do, and the
// glyph shows it: a finger dragging the map, or the page's own scroll.
export function OneFingerControl({ active, onToggle }: OneFingerControlProps) {
	const copy = useCopy(TOPO_COPY);
	const label = active ? copy.oneFingerOff : copy.oneFingerOn;

	return (
		<Tooltip text={label} side="start">
			<button type="button" className={buttonStyles.button} onClick={onToggle}>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{oneFingerGlyph(active)}
				</svg>
				<span className={buttonStyles.spoken}>{label}</span>
			</button>
		</Tooltip>
	);
}
