import { useId, useRef, type KeyboardEvent, type Ref } from 'react';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import { pathOf, type MeasurementState } from './measurement';
import { describeSegments, measurementPrompt } from './measurementCopy';
import { describeMeasuredDistance } from './measurementFormat';
import styles from '../inspection/ToolPanel.module.css';
import { TOPO_COPY } from './topoCopy';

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
	const copy = useCopy(TOPO_COPY).measure;
	const locale = useLocale();
	const promptId = useId();
	const panelRef = useRef<HTMLDivElement>(null);
	if (state.phase === 'inactive') {
		return null;
	}
	const path = pathOf(state);
	const legs = path?.legsKm.length ?? 0;
	const prompt = measurementPrompt(state, locale);
	const distance =
		path && legs > 0 ? describeMeasuredDistance(path.distanceKm, system, locale) : undefined;
	const finished = state.phase === 'finished';
	// The cells a finished measurement no longer uses. In one row they stay, invisible and out of
	// reach, so the card keeps its width and its place and Done stays where it was; upright they take
	// no room.
	const vacant = [copy.undo, copy.finish, copy.clear];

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
			aria-label={copy.group}
			tabIndex={-1}
			className={styles.panel}
			data-stage-obstacle=""
			data-measurement-panel=""
			onKeyDown={onKeyDown}
		>
			<p className={styles.heading}>{copy.label}</p>
			{distance ? (
				<div id={promptId} className={styles.body}>
					<div className={styles.total}>
						<div>
							<p className={styles.caption}>{copy.total}</p>
							<p className={styles.detail}>{describeSegments(legs, locale)}</p>
						</div>
						<p className={styles.figure} data-measurement-figure="">
							<span className={styles.value}>{distance.value}</span>{' '}
							<span className={styles.unit}>{distance.unit}</span>
						</p>
					</div>
				</div>
			) : (
				<div className={styles.body}>
					<p id={promptId} className={styles.prompt}>
						{prompt}
					</p>
				</div>
			)}
			<div className={styles.actionGrid}>
				{finished ? (
					<>
						<button type="button" className={`${styles.action} ${styles.wide}`} onClick={onNew}>
							{copy.newMeasurement}
						</button>
						{vacant.map((label) => (
							<span key={label} className={`${styles.action} ${styles.vacant}`} aria-hidden="true">
								{label}
							</span>
						))}
						<button type="button" className={styles.action} onClick={onDone}>
							{copy.done}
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
							{copy.center}
						</button>
						<button
							type="button"
							className={`${styles.action} ${styles.quiet}`}
							aria-label={copy.undoName}
							aria-disabled={path === undefined}
							onClick={path === undefined ? undefined : onUndo}
						>
							{copy.undo}
						</button>
						<button
							type="button"
							className={`${styles.action} ${styles.primary}`}
							aria-label={copy.finishName}
							aria-disabled={legs === 0}
							onClick={legs === 0 ? undefined : finish}
						>
							{copy.finish}
						</button>
						<button
							type="button"
							className={`${styles.action} ${styles.quiet}`}
							aria-disabled={state.phase === 'first'}
							onClick={state.phase === 'first' ? undefined : onClear}
						>
							{copy.clear}
						</button>
						<button type="button" className={styles.action} onClick={onDone}>
							{copy.done}
						</button>
					</>
				)}
			</div>
		</div>
	);
}
