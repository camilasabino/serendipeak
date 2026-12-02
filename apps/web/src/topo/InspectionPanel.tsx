import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import type { Coordinates } from '../api/contract';
import type { InspectionState } from './inspection';
import { inspectionPrompt } from './inspectionCopy';
import { formatCoordinates } from './inspectionFormat';
import styles from './InspectionPanel.module.css';
import {
	TOPO_INSPECT_CENTER_LABEL,
	TOPO_INSPECT_COPIED,
	TOPO_INSPECT_COPY_FAILED,
	TOPO_INSPECT_COPY_LABEL,
	TOPO_INSPECT_DATUM_LABEL,
	TOPO_INSPECT_DONE_LABEL,
	TOPO_INSPECT_COPY_NAME,
	TOPO_INSPECT_HEADING,
	TOPO_INSPECT_UPDATE_HINT,
	TOPO_INSPECT_LATITUDE_LABEL,
	TOPO_INSPECT_LONGITUDE_LABEL
} from './topoCopy';
import toolStyles from './ToolPanel.module.css';

/** How long "Copied" stays beside the datum before the card goes back to its resting words. */
const NOTICE_MS = 2000;

interface InspectionPanelProps {
	state: InspectionState;
	onMarkCenter: () => void;
	onDone: () => void;
	markCenterRef: Ref<HTMLButtonElement>;
	/** Writes the text to the clipboard; rejects where the browser refuses. */
	writeText?: (text: string) => Promise<void>;
}

/**
 * What the map is asking for and, once a place is selected, its latitude and longitude. The same
 * small card as the measurement's, at the top of the map: no modal, nothing that hides the ground.
 * Its buttons are always the same three, so the card never rearranges under a finger; Copy has
 * nothing to copy until a place is selected and is disabled in place, still
 * reachable by keyboard.
 */
export function InspectionPanel({
	state,
	onMarkCenter,
	onDone,
	markCenterRef,
	writeText = writeToClipboard
}: InspectionPanelProps) {
	const headingId = useId();
	const promptId = useId();
	// Tied to the place it was about, so selecting another one leaves it behind without an effect.
	const [notice, setNotice] = useState<{ place: Coordinates; text: string } | undefined>();
	const timer = useRef<number | undefined>(undefined);
	const selected = state.phase === 'selected' ? state.place : undefined;

	useEffect(() => () => window.clearTimeout(timer.current), []);

	if (state.phase === 'inactive') {
		return null;
	}
	const formatted = selected ? { ...formatCoordinates(selected), place: selected } : undefined;
	const shownNotice = notice?.place === selected ? (notice?.text ?? '') : '';
	const prompt = inspectionPrompt(state);

	const copy = async () => {
		if (!formatted) {
			return;
		}
		let outcome = TOPO_INSPECT_COPIED;
		try {
			await writeText(formatted.copy);
		} catch {
			outcome = TOPO_INSPECT_COPY_FAILED;
		}
		window.clearTimeout(timer.current);
		setNotice({ place: formatted.place, text: outcome });
		timer.current = window.setTimeout(() => setNotice(undefined), NOTICE_MS);
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onDone();
		}
	};

	return (
		<div
			role="group"
			aria-labelledby={headingId}
			className={toolStyles.panel}
			data-stage-obstacle=""
			data-inspection-panel=""
			onKeyDown={onKeyDown}
		>
			<p id={headingId} className={toolStyles.caption}>
				{TOPO_INSPECT_HEADING}
			</p>
			{formatted ? (
				<dl className={styles.coordinates}>
					<div>
						<dt>{TOPO_INSPECT_LATITUDE_LABEL}</dt>
						<dd>{formatted.latitudeLabel}</dd>
					</div>
					<div>
						<dt>{TOPO_INSPECT_LONGITUDE_LABEL}</dt>
						<dd>{formatted.longitudeLabel}</dd>
					</div>
				</dl>
			) : (
				<p id={promptId} className={toolStyles.prompt}>
					{prompt}
				</p>
			)}
			{formatted ? <p className={styles.hint}>{TOPO_INSPECT_UPDATE_HINT}</p> : null}
			<p className={styles.datum}>
				<span>{TOPO_INSPECT_DATUM_LABEL}</span>
				<span role="status" className={styles.notice}>
					{shownNotice}
				</span>
			</p>
			<div className={`${toolStyles.actions} ${styles.actions}`}>
				<button
					ref={markCenterRef}
					type="button"
					className={toolStyles.action}
					aria-describedby={formatted ? undefined : promptId}
					onClick={onMarkCenter}
				>
					{TOPO_INSPECT_CENTER_LABEL}
				</button>
				<button
					type="button"
					className={`${toolStyles.action} ${toolStyles.primary}`}
					aria-label={TOPO_INSPECT_COPY_NAME}
					aria-disabled={!formatted}
					onClick={formatted ? () => void copy() : undefined}
				>
					{TOPO_INSPECT_COPY_LABEL}
				</button>
				<button type="button" className={toolStyles.action} onClick={onDone}>
					{TOPO_INSPECT_DONE_LABEL}
				</button>
			</div>
		</div>
	);
}

function writeToClipboard(text: string): Promise<void> {
	return typeof navigator.clipboard?.writeText === 'function'
		? navigator.clipboard.writeText(text)
		: Promise.reject(new Error('The clipboard is not available'));
}
