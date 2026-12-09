import { useCopy } from '../i18n/catalog';
import styles from '../shell/Segmented.module.css';
import { UNIT_COPY } from './unitCopy';
import { useSetUnitSystem, useUnitSystem } from './UnitPreferenceContext';
import { elevationUnit, UNIT_SYSTEMS } from './unitSystem';

export function UnitSelector() {
	const selected = useUnitSystem();
	const select = useSetUnitSystem();
	const copy = useCopy(UNIT_COPY);

	return (
		<div className={styles.group} role="group" aria-label={copy.group}>
			{UNIT_SYSTEMS.map((system) => (
				<button
					key={system}
					type="button"
					className={styles.option}
					aria-pressed={selected === system}
					aria-label={copy.systems[system]}
					onClick={() => select(system)}
				>
					{elevationUnit(system)}
				</button>
			))}
		</div>
	);
}
