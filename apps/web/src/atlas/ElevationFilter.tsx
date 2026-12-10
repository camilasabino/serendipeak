import { useEffect, useId, useRef, useState } from 'react';
import { useCopy } from '../i18n/catalog';
import { INTEGER_FORMAT } from '../i18n/format';
import { useLocale } from '../i18n/LocaleContext';
import type { UnitSystem } from '../units/unitSystem';
import { ATLAS_COPY, elevationBandLabel, elevationSummary } from './atlasCopy';
import type { ElevationOption } from './atlasFilter';
import controls from './AtlasControls.module.css';
import { bandSelection, type BandSelection } from './elevationBands';
import { FilterPopup } from './FilterPopup';
import popup from './FilterPopup.module.css';
import styles from './ElevationFilter.module.css';

interface ElevationFilterProps {
	/** The bands of the displayed system, after any selected in another. */
	options: readonly ElevationOption[];
	selected: BandSelection | null;
	/** The displayed unit system, which every band is written in. */
	system: UnitSystem;
	onChange: (selection: BandSelection | null) => void;
	/** Why there is nothing to choose, when there is: the button then stays but does not open. */
	unavailable?: string;
}

/**
 * Elevation as a button over a popup of checkboxes, since a native select takes one value. The
 * popup stays open while bands are ticked, and Escape, a press outside or tabbing away closes it.
 */
export function ElevationFilter(props: ElevationFilterProps) {
	const { selected, system, unavailable } = props;
	const [open, setOpen] = useState(false);
	const labelId = useId();
	const hintId = useId();
	const summaryId = useId();
	const popupId = useId();
	const trigger = useRef<HTMLButtonElement>(null);
	const copy = useCopy(ATLAS_COPY);
	const locale = useLocale();
	// The popup is not rendered while the filter is unavailable, so it is not expanded either.
	const expanded = open && !unavailable;

	const dismiss = (restoreFocus: boolean) => {
		setOpen(false);
		if (restoreFocus) {
			trigger.current?.focus();
		}
	};

	return (
		<div className={controls.field}>
			<div className={controls.fieldHead}>
				<span className={controls.fieldLabel} id={labelId}>
					{copy.elevationFilter}
				</span>
				{unavailable && (
					<span className={controls.fieldHint} id={hintId}>
						{unavailable}
					</span>
				)}
			</div>
			<button
				ref={trigger}
				type="button"
				className={controls.trigger}
				aria-expanded={expanded}
				aria-controls={expanded ? popupId : undefined}
				aria-labelledby={`${labelId} ${summaryId}`}
				aria-describedby={unavailable ? hintId : undefined}
				aria-disabled={unavailable ? true : undefined}
				data-active={selected !== null || undefined}
				onClick={() => !unavailable && setOpen(!open)}
				onKeyDown={(event) => {
					if (unavailable) {
						return;
					}
					if (event.key === 'ArrowDown') {
						event.preventDefault();
						setOpen(true);
					}
				}}
			>
				<span id={summaryId} className={controls.triggerValue}>
					<span className={controls.triggerText}>{elevationSummary(selected, locale, system)}</span>
				</span>
				<svg className={controls.chevron} viewBox="0 0 24 24" aria-hidden="true">
					<path d="M6 9l6 6 6-6" />
				</svg>
			</button>
			{expanded && (
				<FilterPopup
					id={popupId}
					anchor={trigger}
					onDismiss={dismiss}
					role="group"
					label={copy.elevationBandsGroup}
				>
					<BandList {...props} />
				</FilterPopup>
			)}
		</div>
	);
}

function MountainCount({ count }: { count: number }) {
	const copy = useCopy(ATLAS_COPY);
	const locale = useLocale();

	return (
		<span className={styles.count}>
			{INTEGER_FORMAT[locale].format(count)}
			<span className={popup.hidden}> {copy.mountainNoun(count)}</span>
		</span>
	);
}

// Mounted only while the popup is open, so focus enters it each time it opens.
function BandList({ options, selected, system, onChange }: ElevationFilterProps) {
	const box = useRef<HTMLDivElement>(null);
	const copy = useCopy(ATLAS_COPY);
	const locale = useLocale();

	// Bands of two systems cannot be selected together: ticking one of another replaces the rest.
	const selectedIn = (own: UnitSystem) => (selected?.system === own ? selected.floors : []);
	const toggle = (own: UnitSystem, floor: number, checked: boolean) => {
		const floors = selectedIn(own);
		onChange(bandSelection(own, checked ? [...floors, floor] : floors.filter((f) => f !== floor)));
	};

	const focusFirst = () => {
		const inputs = box.current?.querySelectorAll<HTMLInputElement>('input');
		const first = box.current?.querySelector<HTMLInputElement>('input:checked') ?? inputs?.[0];
		first?.focus({ preventScroll: true });
	};

	// A band of another system leaves the list once unticked, and would take the focus with it.
	useEffect(() => {
		if (!box.current?.contains(document.activeElement)) {
			focusFirst();
		}
	}, [options]);

	const count = selected?.floors.length ?? 0;

	return (
		<>
			<div ref={box} className={styles.options}>
				{options.map(({ floor, system: own = system, count: matching }) => (
					<label key={`${own}:${floor}`} className={styles.check}>
						<input
							type="checkbox"
							checked={selectedIn(own).includes(floor)}
							onChange={(event) => toggle(own, floor, event.target.checked)}
						/>
						<span className={styles.label}>
							<span>{elevationBandLabel(floor, own, locale, system)}</span>
							<MountainCount count={matching} />
						</span>
					</label>
				))}
			</div>
			<div className={styles.footer}>
				<span aria-hidden="true">{copy.selectedBandCount(count)}</span>
				<button
					type="button"
					className={styles.clear}
					disabled={count === 0}
					aria-label={copy.clearElevationLabel}
					onClick={() => {
						onChange(null);
						focusFirst();
					}}
				>
					{copy.clearElevation}
				</button>
			</div>
		</>
	);
}
