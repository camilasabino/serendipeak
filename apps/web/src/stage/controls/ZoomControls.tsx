import type { ZoomDirection } from '../globe/zoomStep';
import { useCopy } from '../../i18n/catalog';
import { STAGE_COPY } from '../stageCopy';
import { ZOOM_IN_GLYPH, ZOOM_OUT_GLYPH } from './controlGlyphs';
import styles from './StageButton.module.css';
import { Tooltip } from './Tooltip';

interface ZoomControlsProps {
	enabled: boolean;
	onZoom: (direction: ZoomDirection) => void;
}

export function ZoomControls({ enabled, onZoom }: ZoomControlsProps) {
	const copy = useCopy(STAGE_COPY);
	const { tooltips } = copy;

	return (
		<div role="group" aria-label={copy.zoomGroup} className={styles.group} data-stage-obstacle="">
			<Tooltip text={enabled ? tooltips.zoomIn : tooltips.unavailable} side="end">
				<button
					type="button"
					className={styles.button}
					disabled={!enabled}
					onClick={() => onZoom('in')}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						{ZOOM_IN_GLYPH}
					</svg>
					<span className={styles.spoken}>{copy.zoomIn}</span>
				</button>
			</Tooltip>
			<Tooltip text={enabled ? tooltips.zoomOut : tooltips.unavailable} side="end">
				<button
					type="button"
					className={styles.button}
					disabled={!enabled}
					onClick={() => onZoom('out')}
				>
					<svg viewBox="0 0 24 24" aria-hidden="true">
						{ZOOM_OUT_GLYPH}
					</svg>
					<span className={styles.spoken}>{copy.zoomOut}</span>
				</button>
			</Tooltip>
		</div>
	);
}
