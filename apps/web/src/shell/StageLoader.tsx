import { BrandSymbol } from './BrandLogo';
import { ContourMotif } from './ContourMotif';
import { LOADING_CONTOURS } from './contourPatterns';
import styles from './StageLoader.module.css';

interface StageLoaderProps {
	/** What the stage is preparing. */
	label: string;
	/** Set where the loader is its own live region; omitted inside one that outlives it. */
	role?: 'status';
	className?: string;
}

/** The branded cover over a stage that has nothing coherent to show yet, whatever draws it. */
export function StageLoader({ label, role, className }: StageLoaderProps) {
	return (
		<div className={className ? `${styles.loader} ${className}` : styles.loader} role={role}>
			<ContourMotif
				pattern={LOADING_CONTOURS}
				level="index"
				align="center"
				reveal
				className={styles.motif}
			/>
			<div className={styles.lockup}>
				<BrandSymbol className={styles.symbol} />
				<p className={styles.name}>SerendiPeak</p>
				<p className={styles.label}>{label}</p>
			</div>
		</div>
	);
}
