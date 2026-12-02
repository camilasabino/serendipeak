import { useId, useRef, type KeyboardEvent, type Ref } from 'react';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import { pathOf, type MeasurementState } from './measurement';
import { describeSegments, measurementPrompt } from './measurementCopy';
import { describeMeasuredDistance } from './measurementFormat';
import styles from '../inspection/ToolPanel.module.css';
import {
	TOPO_MEASURE_CENTER_LABEL,
	TOPO_MEASURE_CLEAR_LABEL,
	TOPO_MEASURE_DONE_LABEL,
	TOPO_MEASURE_FINISH_LABEL,
	TOPO_MEASURE_FINISH_NAME,
	TOPO_MEASURE_GROUP_LABEL,
	TOPO_MEASURE_LABEL,
	TOPO_MEASURE_NEW_LABEL,
	TOPO_MEASURE_RESULT_LABEL,
	TOPO_MEASURE_UNDO_LABEL,
	TOPO_MEASURE_UNDO_NAME
} from './topoCopy';

// The cells a finished measurement no longer uses. In one row they stay, invisible and out of reach,
// so the card keeps its width and its place and Done stays where it was; upright they take no room.
const VACANT = [TOPO_MEASURE_UNDO_LABEL, TOPO_MEASURE_FINISH_LABEL, TOPO_MEASURE_CLEAR_LABEL];

interface MeasurementPanelProps {
	state: MeasurementState;
	onMarkCenter: () => void;
	onUndo: () => void;
	onFinish: () => void;
	/** Forgets the places and keeps measuring. */
	onClear: () => void;
	/** Starts over from a finished measurement. */
	onNew: () => void;
	onDone: () => void;
	markCenterRef: Ref<HTMLButtonElement>;
}

/**
 * What the map is asking for and, once there is a leg, the total distance along the places chosen
 * in the reader's units. A small card at the top of the map: no modal, nothing that hides the ground.
 *
 * While places are being taken its buttons stay the same, so the card never rearranges under a
 * finger as the path grows: the one that has nothing to do is disabled in place and stays reachable
 * by keyboard. Finishing swaps them for the two that remain meaningful, on the same grid and with
 * Finish's cell left empty, so a second tap on it cannot discard the result. Focus moves to the card itself, not to
 * a button, so a key held down on Finish cannot repeat onto one either.
 */
export function MeasurementPanel({
	state,
	onMarkCenter,
	onUndo,
	onFinish,
	onClear,
	onNew,
	onDone,
	markCenterRef
}: MeasurementPanelProps) {
	const system = useUnitSystem();
	const promptId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	if (state.phase === 'inactive') {
		return null;
	}
	const path = pathOf(state);
	const legs = path?.legsKm.length ?? 0;
	const prompt = measurementPrompt(state);
	const distance = path && legs > 0 ? describeMeasuredDistance(path.distanceKm, system) : undefined;
	const finished = state.phase === 'finished';

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onDone();
		}
	};
	const finish = () => {
		onFinish();
		panelRef.current?.focus();
	};

	return (
		<div
			ref={panelRef}
			role="group"
			aria-label={TOPO_MEASURE_GROUP_LABEL}
			tabIndex={-1}
			className={styles.panel}
			data-stage-obstacle=""
			data-measurement-panel=""
			onKeyDown={onKeyDown}
		>
			<p className={styles.heading}>{TOPO_MEASURE_LABEL}</p>
			{distance ? (
				<div id={promptId}>
					<p className={styles.caption}>{TOPO_MEASURE_RESULT_LABEL}</p>
					<div className={styles.total}>
						<p className={styles.figure} data-measurement-figure="">
							<span className={styles.value}>{distance.value}</span>{' '}
							<span className={styles.unit}>{distance.unit}</span>
						</p>
						<p className={styles.detail}>{describeSegments(legs)}</p>
					</div>
				</div>
			) : (
				<p id={promptId} className={styles.prompt}>
					{prompt}
				</p>
			)}
			<div className={styles.actionGrid}>
				{finished ? (
					<>
						<button type="button" className={`${styles.action} ${styles.wide}`} onClick={onNew}>
							{TOPO_MEASURE_NEW_LABEL}
						</button>
						{VACANT.map((label) => (
							<span key={label} className={`${styles.action} ${styles.vacant}`} aria-hidden="true">
								{label}
							</span>
						))}
						<button type="button" className={styles.action} onClick={onDone}>
							{TOPO_MEASURE_DONE_LABEL}
						</button>
					</>
				) : (
					<>
						<button
							ref={markCenterRef}
							type="button"
							className={`${styles.action} ${styles.quiet} ${styles.wide}`}
							aria-describedby={promptId}
							onClick={onMarkCenter}
						>
							{TOPO_MEASURE_CENTER_LABEL}
						</button>
						<button
							type="button"
							className={`${styles.action} ${styles.quiet}`}
							aria-label={TOPO_MEASURE_UNDO_NAME}
							aria-disabled={path === undefined}
							onClick={path === undefined ? undefined : onUndo}
						>
							{TOPO_MEASURE_UNDO_LABEL}
						</button>
						<button
							type="button"
							className={`${styles.action} ${styles.primary}`}
							aria-label={TOPO_MEASURE_FINISH_NAME}
							aria-disabled={legs === 0}
							onClick={legs === 0 ? undefined : finish}
						>
							{TOPO_MEASURE_FINISH_LABEL}
						</button>
						<button
							type="button"
							className={`${styles.action} ${styles.quiet}`}
							aria-disabled={state.phase === 'first'}
							onClick={state.phase === 'first' ? undefined : onClear}
						>
							{TOPO_MEASURE_CLEAR_LABEL}
						</button>
						<button type="button" className={styles.action} onClick={onDone}>
							{TOPO_MEASURE_DONE_LABEL}
						</button>
					</>
				)}
			</div>
		</div>
	);
}
