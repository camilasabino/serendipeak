import { useCopy } from '../i18n/catalog';
import { Tooltip } from '../stage/controls/Tooltip';
import {
	DETAILS_COPY,
	DETAILS_PANEL_ID,
	DETAILS_TOGGLE_ID,
	PANEL_WIDTH_COPY,
	type DetailsContext
} from './detailsCopy';
import styles from './DetailsToggle.module.css';

interface DetailsToggleProps {
	context: DetailsContext;
	collapsed: boolean;
	onToggle: () => void;
	expanded?: boolean;
	/** Offers the second tab, which widens the sheet and narrows it back. */
	onWidthToggle?: () => void;
}

/**
 * The tab on the stage's right edge, which is the boundary with the details sheet while the sheet is
 * open and the viewport's edge once it is closed. Its place never changes, so a reader who closed
 * the sheet finds the way back where the press was. The chevron points where the sheet goes: out of
 * the way to the right while it is open, back in to the left while it is closed.
 *
 * Under it, on a sheet that can be widened, a second tab does that while the sheet is open. Its
 * arrows point the way the edge will move.
 */
export function DetailsToggle({
	context,
	collapsed,
	onToggle,
	expanded = false,
	onWidthToggle
}: DetailsToggleProps) {
	const copy = useCopy(DETAILS_COPY[context]);
	const widthCopy = useCopy(PANEL_WIDTH_COPY);

	return (
		<div className={styles.dock} data-panel-edge="">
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
			{onWidthToggle && !collapsed && (
				<Tooltip text={expanded ? widthCopy.restore : widthCopy.expand} side="start">
					<button
						type="button"
						className={styles.toggle}
						aria-pressed={expanded}
						aria-controls={DETAILS_PANEL_ID}
						onClick={onWidthToggle}
						data-stage-obstacle=""
					>
						<span className={styles.tab} aria-hidden="true">
							<svg viewBox="0 0 24 24">
								<path
									d={
										expanded
											? 'M3 12h6.5M6 8.5 9.5 12 6 15.5M21 12h-6.5M18 8.5 14.5 12l3.5 3.5'
											: 'M9.5 12H3M6.5 8.5 3 12l3.5 3.5M14.5 12H21M17.5 8.5 21 12l-3.5 3.5'
									}
								/>
							</svg>
						</span>
						<span className={styles.spoken}>{widthCopy.label}</span>
					</button>
				</Tooltip>
			)}
		</div>
	);
}
