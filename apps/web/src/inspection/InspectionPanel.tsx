import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react';
import type { Coordinates } from '../api/contract';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import type { Locale } from '../i18n/locales';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import type { UnitSystem } from '../units/unitSystem';
import {
	elevationOf,
	TERRAIN_ELEVATION_IDLE,
	type PlaceElevation,
	type TerrainElevationState
} from './elevation/terrainElevation';
import type { InspectionState } from './inspection';
import { writeToClipboard } from './clipboard';
import { INSPECTION_COPY, inspectionPrompt, type InspectionCopy } from './inspectionCopy';
import { formatCoordinates, formatTerrainElevation } from './inspectionFormat';
import styles from './InspectionPanel.module.css';
import { COPY_GLYPH } from '../stage/controls/controlGlyphs';
import { Tooltip } from '../stage/controls/Tooltip';
import toolStyles from './ToolPanel.module.css';

/** How long the copy notice stays over the label before the card goes back to its resting words. */
const NOTICE_MS = 2000;

interface InspectionPanelProps {
	state: InspectionState;
	/** The terrain height of the selected place; the place's own coordinates never wait for it. */
	elevation?: TerrainElevationState;
	onMarkCenter: () => void;
	onDone: () => void;
	/**
	 * Why the last request for the middle of the view took nothing, or '' while there is nothing to
	 * say. Given only where the middle can show no terrain; its region is then always mounted.
	 */
	notice?: string;
	markCenterRef: Ref<HTMLButtonElement>;
	/** Writes the text to the clipboard; rejects where the browser refuses. */
	writeText?: (text: string) => Promise<void>;
}

/**
 * What the map is asking for and, once a place is selected, its latitude and longitude, and below
 * them, set apart from the WGS 84 reference they are given in, an approximate terrain height that
 * arrives when its lookup does. The same
 * small card as the measurement's, at the top of the map: no modal, nothing that hides the ground.
 * Its buttons are always the same three, so the card never rearranges under a finger; Copy has
 * nothing to copy until a place is selected and is disabled in place, still
 * reachable by keyboard.
 */
export function InspectionPanel({
	state,
	elevation = TERRAIN_ELEVATION_IDLE,
	onMarkCenter,
	onDone,
	notice: miss,
	markCenterRef,
	writeText = writeToClipboard
}: InspectionPanelProps) {
	const system = useUnitSystem();
	const copy = useCopy(INSPECTION_COPY);
	const locale = useLocale();
	const headingId = useId();
	const promptId = useId();
	// Tied to the place it was about, so selecting another one leaves it behind without an effect.
	const [notice, setNotice] = useState<
		{ place: Coordinates; outcome: 'copied' | 'copyFailed' } | undefined
	>();
	const timer = useRef<number | undefined>(undefined);
	const selected = state.phase === 'selected' ? state.place : undefined;

	useEffect(() => () => window.clearTimeout(timer.current), []);

	if (state.phase === 'inactive') {
		return null;
	}
	const formatted = selected
		? { ...formatCoordinates(selected, locale), place: selected }
		: undefined;
	const shownNotice = notice && notice.place === selected ? copy[notice.outcome] : '';
	const prompt = inspectionPrompt(state, locale);
	const shownElevation = selected ? elevationOf(elevation, selected) : undefined;

	const copyPosition = async () => {
		if (!formatted) {
			return;
		}
		let outcome: 'copied' | 'copyFailed' = 'copied';
		try {
			await writeText(formatted.copy);
		} catch {
			outcome = 'copyFailed';
		}
		window.clearTimeout(timer.current);
		setNotice({ place: formatted.place, outcome });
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
			className={`${toolStyles.panel} ${styles.card}`}
			data-stage-obstacle=""
			data-inspection-panel=""
			onKeyDown={onKeyDown}
		>
			<p id={headingId} className={toolStyles.heading}>
				{copy.heading}
			</p>
			{formatted ? (
				<>
					<div className={styles.section}>
						<div className={styles.sectionHead}>
							{/* The copy notice is written over the label in the same cell, so the card keeps its height. */}
							<p className={styles.sectionLabel}>
								<span data-hidden={shownNotice !== '' ? '' : undefined}>
									{copy.coordinates}
									<span className={styles.datum}>
										<span aria-hidden="true" className={styles.dot}>
											{' '}
											·{' '}
										</span>
										{copy.datum}
									</span>
								</span>
								<span role="status" className={styles.notice}>
									{shownNotice}
								</span>
							</p>
							<Tooltip text={copy.copyName} side="start">
								<button
									type="button"
									className={styles.copy}
									aria-label={copy.copyName}
									onClick={() => void copyPosition()}
								>
									<svg viewBox="0 0 24 24" aria-hidden="true">
										{COPY_GLYPH}
									</svg>
								</button>
							</Tooltip>
						</div>
						<dl className={styles.coordinates}>
							<div>
								<dt>{copy.latitude}</dt>
								<dd>{formatted.latitudeLabel}</dd>
							</div>
							<div>
								<dt>{copy.longitude}</dt>
								<dd>{formatted.longitudeLabel}</dd>
							</div>
						</dl>
					</div>
					{shownElevation ? (
						<div className={styles.terrain}>
							<p className={styles.terrainLabel}>{copy.elevation}</p>
							<p
								className={styles.terrainValue}
								data-figure={shownElevation.phase === 'available' ? '' : undefined}
							>
								{elevationText(shownElevation, system, copy, locale)}
							</p>
						</div>
					) : null}
					<p className={styles.hint}>{copy.updateHint}</p>
				</>
			) : (
				<p id={promptId} className={toolStyles.prompt}>
					{prompt}
				</p>
			)}
			{miss !== undefined && (
				<p role="status" className={styles.miss}>
					{miss}
				</p>
			)}
			<div className={`${toolStyles.actions} ${styles.actions}`}>
				<button
					ref={markCenterRef}
					type="button"
					className={`${toolStyles.action} ${toolStyles.quiet}`}
					aria-describedby={formatted ? undefined : promptId}
					onClick={onMarkCenter}
				>
					{copy.center}
				</button>
				<button type="button" className={toolStyles.action} onClick={onDone}>
					{copy.done}
				</button>
			</div>
		</div>
	);
}

function elevationText(
	elevation: PlaceElevation,
	system: UnitSystem,
	copy: InspectionCopy,
	locale: Locale
): string {
	switch (elevation.phase) {
		case 'available':
			return formatTerrainElevation(elevation.meters, system, locale).text;
		case 'unavailable':
			return copy.elevationUnavailable;
		case 'loading':
			return copy.elevationLoading;
	}
}
