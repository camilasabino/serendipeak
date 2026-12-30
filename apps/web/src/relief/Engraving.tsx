import styles from './Engraving.module.css';
import { isDrawn, planUrl } from './reliefs';

/** The mountain from above, in hachures: it opens the page behind the name and measures nothing. */
export function Engraving({ slug }: { slug: string }) {
	if (!isDrawn(slug)) {
		return null;
	}

	return (
		<div className={styles.engraving} aria-hidden="true">
			{/* eslint-disable-next-line @next/next/no-img-element -- static artwork, already sized and encoded */}
			<img key={slug} src={planUrl(slug)} width={720} height={720} alt="" />
		</div>
	);
}
