import { useId } from 'react';
import { useCopy } from '../i18n/catalog';
import { ExternalLink } from '../links/ExternalLink';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import styles from './Profile.module.css';
import { RELIEF_COPY, RELIEF_SOURCE_URL } from './reliefCopy';
import { columnsUrl, profileOf } from './reliefs';

/** The drawing is 400 units wide and its line 120: the cut's own data is scaled up to it. */
const WIDTH = 400;
const LINE_SCALE = WIDTH / 120;
/** Room over the highest point for the mark that stands on the summit. */
const SKY = 14;
/** The drawing has a margin over its line, so the line's own width is never cut. */
const DRAWING_MARGIN = 8 / 3;

/** The cut west to east through the summit, at true scale: how steep the mountain is, in no figures. */
export function Profile({ slug }: { slug: string }) {
	const system = useUnitSystem();
	const copy = useCopy(RELIEF_COPY);
	const caption = useId();
	const profile = profileOf(slug);
	if (!profile) {
		return null;
	}

	const depth = profile.height * LINE_SCALE;
	const summit = SKY + profile.summit;

	return (
		// Named by the caption alone: the source beside it is a link of its own.
		<figure className={styles.profile} aria-labelledby={caption}>
			<svg className={styles.cut} viewBox={`0 0 ${WIDTH} ${SKY + depth}`} aria-hidden="true">
				<image
					href={columnsUrl(slug)}
					y={SKY - DRAWING_MARGIN}
					width={WIDTH}
					height={depth + DRAWING_MARGIN}
				/>
				<path className={styles.summit} d={`M200 ${summit - 7}L206.4 ${summit + 4.4}H193.6Z`} />
			</svg>
			<div className={styles.span} aria-hidden="true">
				<span>{copy.west}</span>
				<span className={styles.width}>{copy.span[system]}</span>
				<span>{copy.east}</span>
			</div>
			<figcaption className={styles.caption}>
				<span id={caption}>{copy.profileCaption}</span>{' '}
				<ExternalLink href={RELIEF_SOURCE_URL}>{copy.source}</ExternalLink>
			</figcaption>
		</figure>
	);
}
