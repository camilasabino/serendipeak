import styles from './CopyNotice.module.css';

// Kept mounted while empty: a live region inserted already filled is not reliably read.
export function CopyNotice({ text }: { text: string }) {
	return (
		<p role="status" className={styles.copyNotice}>
			{text}
		</p>
	);
}
