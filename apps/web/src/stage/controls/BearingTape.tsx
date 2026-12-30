import type { Locale } from '../../i18n/locales';
import { cardinalLabel, normalizeDegrees } from '../globe/orientation';
import { STAGE_COPY } from '../stageCopy';
import styles from './Compass.module.css';

/**
 * The tape is drawn in its own pixels, 264 wide, with the origin at its middle, where the bearing
 * faced is. It is laid out 40 high; a shorter capsule trims as much above as below, so ticks start
 * 2 below the upper edge of the drawing and hang from the upper edge of that capsule too.
 */
const PIXELS_PER_DEGREE = 4;
const HALF_SPAN_DEGREES = 36;
const TICK_DEGREES = 5;
const FIGURE_DEGREES = 15;
const POINT_DEGREES = 45;
/** Half the reading's window. A figure too close to it waits until it has slid clear, never half hidden. */
const READING_HALF_PX = 34;

interface BearingTapeProps {
	headingDegrees: number;
	/** What the view faces, as degrees and a compass point. */
	reading: string;
	locale: Locale;
}

/** The bearings the view spans, sliding behind the one it faces, which stays readable in the middle. */
export function BearingTape({ headingDegrees, reading, locale }: BearingTapeProps) {
	const { letters } = STAGE_COPY[locale].compass;
	const first = Math.ceil((headingDegrees - HALF_SPAN_DEGREES) / TICK_DEGREES) * TICK_DEGREES;
	const ticks: number[] = [];
	for (let at = first; at <= headingDegrees + HALF_SPAN_DEGREES; at += TICK_DEGREES) {
		ticks.push(at);
	}

	return (
		<div className={styles.capsule} aria-hidden="true">
			<svg className={styles.tape} viewBox="-132 -20 264 40" preserveAspectRatio="xMidYMid slice">
				{ticks.map((at) => {
					const x = (at - headingDegrees) * PIXELS_PER_DEGREE;
					const bearing = normalizeDegrees(at);
					const isPoint = bearing % POINT_DEGREES === 0;
					const isFigure = bearing % FIGURE_DEGREES === 0;
					const clear = Math.abs(x) > READING_HALF_PX + (isPoint ? 12 : 14);

					return (
						<g key={at}>
							<path d={`M${x} -20V${isPoint ? -9 : isFigure ? -11 : -13}`} />
							{isFigure && clear && (
								<text x={x} y={isPoint ? 5.5 : 4.5} className={isPoint ? styles.point : undefined}>
									{isPoint ? letters[cardinalLabel(bearing)!] : bearing}
								</text>
							)}
						</g>
					);
				})}
			</svg>
			<b className={styles.readout}>{reading}</b>
		</div>
	);
}
