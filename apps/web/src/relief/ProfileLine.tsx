import { useId } from 'react';
import styles from './ProfileLine.module.css';
import { profileOf } from './reliefs';

/** Every line in a list is drawn in a box of this height, so one scale serves them all. */
const BOX_HEIGHT = 40;

/** A mountain's cut small enough for a row, over a veil of snow that fades into the ground. */
export function ProfileLine({ slug }: { slug: string }) {
	const veil = useId();
	const profile = profileOf(slug);
	if (!profile) {
		return null;
	}
	const { line, height } = profile;

	return (
		<svg
			className={styles.profile}
			viewBox={`0 ${height - BOX_HEIGHT} 120 ${BOX_HEIGHT}`}
			preserveAspectRatio="xMidYMax meet"
			aria-hidden="true"
		>
			<linearGradient id={veil} x1="0" x2="0" y1="0" y2="1">
				<stop stopColor="var(--sp-snow)" stopOpacity="0.2" />
				<stop offset="1" stopColor="var(--sp-snow)" stopOpacity="0" />
			</linearGradient>
			<path fill={`url(#${veil})`} d={`${line}L120 ${height}L0 ${height}Z`} />
			<path className={styles.line} d={line} />
		</svg>
	);
}
