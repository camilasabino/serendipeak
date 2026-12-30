import { compassRoseRotationDegrees } from '../globe/orientation';
import styles from './Compass.module.css';

interface BearingDialProps {
	headingDegrees: number;
	degrees: string;
	point: string;
}

/**
 * The compass on a phone, as wide as one button: the bearing faced in the middle, and a mark that
 * travels round the rim to north, so the view's orientation reads without a tape.
 */
export function BearingDial({ headingDegrees, degrees, point }: BearingDialProps) {
	return (
		<div className={styles.dial} aria-hidden="true">
			<svg
				viewBox="-22 -22 44 44"
				style={{ transform: `rotate(${compassRoseRotationDegrees(headingDegrees)}deg)` }}
			>
				<path className={styles.ticks} d="M19 0H21M-19 0H-21M0 19V21" />
				<path className={styles.north} d="M0 -21.5L3.4 -16.6H-3.4Z" />
			</svg>
			<b className={styles.faced}>{point}</b>
			<span className={styles.degrees}>{degrees}</span>
		</div>
	);
}
