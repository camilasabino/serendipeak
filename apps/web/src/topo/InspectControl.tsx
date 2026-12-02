import type { Ref } from 'react';
import { INSPECT_GLYPH } from '../stage/controls/controlGlyphs';
import buttonStyles from '../stage/controls/StageButton.module.css';
import { Tooltip } from '../stage/controls/Tooltip';
import { TOPO_INSPECT_LABEL } from './topoCopy';

interface InspectControlProps {
	/** Whether the map is taking a place to inspect now. */
	active: boolean;
	onToggle: () => void;
	buttonRef?: Ref<HTMLButtonElement>;
}

// Axes arrowed up and right: a position on the map, not a pointer or a pin, so it stands for the
// point's coordinates and its elevation alike. Like Measure distance, the name stays the same and
// the pressed state says the tool is on: it is a mode that changes what a click on the map does.
export function InspectControl({ active, onToggle, buttonRef }: InspectControlProps) {
	return (
		<Tooltip text={TOPO_INSPECT_LABEL} side="start">
			<button
				ref={buttonRef}
				type="button"
				className={buttonStyles.button}
				aria-pressed={active}
				onClick={onToggle}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{INSPECT_GLYPH}
				</svg>
				<span className={buttonStyles.spoken}>{TOPO_INSPECT_LABEL}</span>
			</button>
		</Tooltip>
	);
}
