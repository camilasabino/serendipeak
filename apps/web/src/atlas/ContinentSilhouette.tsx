import styles from './ContinentSilhouette.module.css';
import silhouettes from './continents.json';

// Drawn from Natural Earth by scripts/continents/draw.py, each in a box 100 units wide.
const PATHS = silhouettes as Readonly<Record<string, string>>;

/** The shape of a continent beside its name, which says the same: it is left out of the reading. */
export function ContinentSilhouette({ code }: { code: string }) {
	if (!Object.hasOwn(PATHS, code)) {
		return null;
	}

	return (
		<svg className={styles.silhouette} viewBox="0 0 100 100" aria-hidden="true">
			<path d={PATHS[code]} />
		</svg>
	);
}
