import { isDrawn, planUrl } from './reliefs';
import styles from './ReliefMotif.module.css';

interface ReliefMotifProps {
	/** Pages with no mountain of their own borrow Fuji, the most recognizable from above. */
	slug?: string;
	/** The host places, sizes and masks the drawing, clear of any text. */
	className?: string;
}

/** One mountain's hachures as an ornament. It carries no number and stands beside no measuring line. */
export function ReliefMotif({ slug = 'mount-fuji', className }: ReliefMotifProps) {
	if (!isDrawn(slug)) {
		return null;
	}

	return (
		<div className={className ? `${styles.motif} ${className}` : styles.motif} aria-hidden="true">
			{/* eslint-disable-next-line @next/next/no-img-element -- static artwork, already sized and encoded */}
			<img src={planUrl(slug)} alt="" decoding="async" />
		</div>
	);
}
