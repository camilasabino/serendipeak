import type { Ref } from 'react';
import { useCopy } from '../i18n/catalog';
import { MEASURE_GLYPH } from '../stage/controls/controlGlyphs';
import buttonStyles from '../stage/controls/StageButton.module.css';
import { Tooltip } from '../stage/controls/Tooltip';
import { TOPO_COPY } from './topoCopy';

interface MeasureControlProps {
	/** Whether the map is taking points for a measurement now. */
	active: boolean;
	onToggle: () => void;
	buttonRef?: Ref<HTMLButtonElement>;
}

// The name stays the same and the pressed state says whether the tool is on: unlike the markers
// switch, turning it on changes what the map does, so the reader should hear that it is a mode.
export function MeasureControl({ active, onToggle, buttonRef }: MeasureControlProps) {
	const { label } = useCopy(TOPO_COPY).measure;

	return (
		<Tooltip text={label} side="start">
			<button
				ref={buttonRef}
				type="button"
				className={buttonStyles.button}
				aria-pressed={active}
				onClick={onToggle}
			>
				<svg viewBox="0 0 24 24" aria-hidden="true">
					{MEASURE_GLYPH}
				</svg>
				<span className={buttonStyles.spoken}>{label}</span>
			</button>
		</Tooltip>
	);
}
