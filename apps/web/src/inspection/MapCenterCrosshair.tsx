import styles from './ToolPanel.module.css';

/** The middle of the map, marked while a tool takes places: the place Use map center and Enter take. */
export function MapCenterCrosshair({ shown }: { shown: boolean }) {
	if (!shown) {
		return null;
	}

	return (
		<svg className={styles.crosshair} viewBox="0 0 32 32" aria-hidden="true">
			<path className={styles.casing} d="M16 2v7M16 23v7M2 16h7M23 16h7" />
			<path className={styles.stroke} d="M16 2v7M16 23v7M2 16h7M23 16h7" />
		</svg>
	);
}
