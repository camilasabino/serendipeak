import type { Ref } from 'react';
import buttonStyles from '../stage/controls/StageButton.module.css';
import { Tooltip } from '../stage/controls/Tooltip';
import { TOPO_INSPECT_LABEL } from './topoCopy';

interface InspectControlProps {
	/** Whether the map is taking a place to inspect now. */
	active: boolean;
	onToggle: () => void;
	buttonRef?: Ref<HTMLButtonElement>;
}

// Coordinate axes, arrowed up and right: coordinates, not a pointer or a pin. Like Measure distance, the name stays the same and the pressed state says the tool is on: it is a
// mode that changes what a click on the map does.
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
					<path d="M4.5 13h15M11 19.5v-15M8.4 7.3L11 4.5l2.6 2.8M16.7 10.4L19.5 13l-2.8 2.6" />
				</svg>
				<span className={buttonStyles.spoken}>{TOPO_INSPECT_LABEL}</span>
			</button>
		</Tooltip>
	);
}
