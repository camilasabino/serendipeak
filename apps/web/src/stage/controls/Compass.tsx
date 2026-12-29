import { useLocale } from '../../i18n/LocaleContext';
import { bearingReading, compassSpokenLabel } from '../globe/orientation';
import { BearingDial } from './BearingDial';
import { BearingTape } from './BearingTape';
import styles from './Compass.module.css';

interface CompassProps {
	headingDegrees: number | undefined;
}

/** Which way the view faces: a tape of bearings, or a dial where there is no room for one. */
export function Compass({ headingDegrees }: CompassProps) {
	const locale = useLocale();
	if (headingDegrees === undefined) {
		return null;
	}

	const reading = bearingReading(headingDegrees, locale);
	const spoken = compassSpokenLabel(headingDegrees, locale);
	if (reading === undefined || spoken === undefined) {
		return null;
	}

	return (
		<div className={styles.compass} data-stage-obstacle="">
			<p className={styles.spoken}>{spoken}</p>
			<BearingTape
				headingDegrees={headingDegrees}
				reading={`${reading.degrees} ${reading.point}`}
				locale={locale}
			/>
			<BearingDial headingDegrees={headingDegrees} {...reading} />
		</div>
	);
}
