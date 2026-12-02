import { useId, type KeyboardEvent, type Ref } from 'react';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import type { MeasurementState } from './measurement';
import { measurementPrompt } from './measurementCopy';
import { describeMeasuredDistance } from './measurementFormat';
import styles from './ToolPanel.module.css';
import {
	TOPO_MEASURE_CENTER_LABEL,
	TOPO_MEASURE_CLEAR_LABEL,
	TOPO_MEASURE_DONE_LABEL,
	TOPO_MEASURE_GROUP_LABEL,
	TOPO_MEASURE_LABEL,
	TOPO_MEASURE_RESULT_LABEL
} from './topoCopy';

interface MeasurementPanelProps {
	state: MeasurementState;
	onMarkCenter: () => void;
	onClear: () => void;
	onDone: () => void;
	markCenterRef: Ref<HTMLButtonElement>;
}

/**
 * What the map is asking for and, once two points are placed, the straight-line distance between
 * them in the reader's units. A small card at the top of the map: no modal, nothing that hides the
 * ground. Its buttons are always the same three, so the card never rearranges under a finger;
 * the one that has nothing to do is disabled in place and stays reachable by keyboard.
 */
export function MeasurementPanel({
	state,
	onMarkCenter,
	onClear,
	onDone,
	markCenterRef
}: MeasurementPanelProps) {
	const system = useUnitSystem();
	const headingId = useId();
	const promptId = useId();
	if (state.phase === 'inactive') {
		return null;
	}
	const prompt = measurementPrompt(state);
	const picking = prompt !== undefined;
	const distance =
		state.phase === 'complete' ? describeMeasuredDistance(state.distanceKm, system) : undefined;

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			onDone();
		}
	};

	return (
		<div
			role="group"
			aria-label={TOPO_MEASURE_GROUP_LABEL}
			className={styles.panel}
			data-stage-obstacle=""
			data-measurement-panel=""
			onKeyDown={onKeyDown}
		>
			<p id={headingId} className={styles.caption}>
				{TOPO_MEASURE_LABEL}
			</p>
			{distance ? (
				<div id={promptId}>
					<p className={styles.caption}>{TOPO_MEASURE_RESULT_LABEL}</p>
					<p className={styles.figure}>
						<span className={styles.value}>{distance.value}</span>{' '}
						<span className={styles.unit}>{distance.unit}</span>
					</p>
				</div>
			) : (
				<p id={promptId} className={styles.prompt}>
					{prompt}
				</p>
			)}
			<div className={styles.actions}>
				<button
					ref={markCenterRef}
					type="button"
					className={styles.action}
					aria-disabled={!picking}
					aria-describedby={promptId}
					onClick={picking ? onMarkCenter : undefined}
				>
					{TOPO_MEASURE_CENTER_LABEL}
				</button>
				<button
					type="button"
					className={styles.action}
					aria-disabled={state.phase === 'first'}
					onClick={state.phase === 'first' ? undefined : onClear}
				>
					{TOPO_MEASURE_CLEAR_LABEL}
				</button>
				<button type="button" className={styles.action} onClick={onDone}>
					{TOPO_MEASURE_DONE_LABEL}
				</button>
			</div>
		</div>
	);
}
