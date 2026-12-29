import styles from './BrandLogo.module.css';
import { PASS_MARK } from './passMark';

interface BrandLogoProps {
	/** The host sets the mark's height or the name's type size; the rest follows from the drawing. */
	className?: string;
}

const classes = (own: string | undefined, host: string | undefined) =>
	host ? `${own} ${host}` : own;

/** The isotype. Decorative: the surrounding link or status names it. */
export function BrandSymbol({ className }: BrandLogoProps) {
	const { width, height, left, right } = PASS_MARK;

	return (
		<svg
			className={classes(styles.symbol, className)}
			viewBox={`0 0 ${width} ${height}`}
			aria-hidden="true"
			focusable="false"
			data-brand="symbol"
		>
			<path className={styles.snow} d={left} />
			<path className={styles.ochre} d={right} />
		</svg>
	);
}

export function BrandWordmark({ className }: BrandLogoProps) {
	return (
		<span className={classes(styles.wordmark, className)} data-brand="wordmark" translate="no">
			{'Serendi'}
			<span className={styles.peak}>{'Peak'}</span>
		</span>
	);
}
