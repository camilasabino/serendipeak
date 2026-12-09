import { useCopy } from '../i18n/catalog';
import { Tooltip } from '../stage/controls/Tooltip';
import {
	DETAILS_COPY,
	DETAILS_PANEL_ID,
	DETAILS_TOGGLE_ID,
	type DetailsContext
} from './detailsCopy';
import styles from './DetailsToggle.module.css';

interface DetailsToggleProps {
	context: DetailsContext;
	collapsed: boolean;
	onToggle: () => void;
}

/**
 * The tab on the stage's right edge, which is the boundary with the details sheet while the sheet is
 * open and the viewport's edge once it is closed. Its place never changes, so a reader who closed
 * the sheet finds the way back where the press was. The chevron points where the sheet goes: out of
 * the way to the right while it is open, back in to the left while it is closed.
 */
export function DetailsToggle({ context, collapsed, onToggle }: DetailsToggleProps) {
	const copy = useCopy(DETAILS_COPY[context]);

	return (
		<div className={styles.dock}>
			<Tooltip text={collapsed ? copy.show : copy.hide} side="start">
				<button
					id={DETAILS_TOGGLE_ID}
					type="button"
					className={styles.toggle}
					aria-expanded={!collapsed}
					aria-controls={DETAILS_PANEL_ID}
					onClick={onToggle}
					// Marks laid over the stage keep clear of it, as of the stage's own controls.
					data-stage-obstacle=""
				>
					<span className={styles.tab} aria-hidden="true">
						<svg viewBox="0 0 24 24">
							<path d={collapsed ? 'M14.5 6.5 9 12l5.5 5.5' : 'M9.5 6.5 15 12l-5.5 5.5'} />
						</svg>
					</span>
					<span className={styles.spoken}>{copy.label}</span>
				</button>
			</Tooltip>
		</div>
	);
}
