import { useRef, type CSSProperties } from 'react';
import type { Mountain } from '../api/contract';
import { formatElevation } from '../formatElevation';
import { useLocale } from '../i18n/LocaleContext';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import { formatPlaceParts } from './format';
import { nameEms } from './nameWidth';
import styles from './StageTitle.module.css';
import { useTitleAway } from './useTitleAway';

/** A name longer than this is set a step smaller on a wide stage. */
const LONG_NAME = 13;

interface StageTitleProps {
	mountain: Mountain;
	/** Over the map the sheet names the mountain instead. */
	onTerrain: boolean;
	/** Whether the reader closed the details sheet, which takes this title with it. */
	sheetClosed: boolean;
}

/** The day's mountain, signed over the terrain. Decorative: the page's own heading stays in the document. */
export function StageTitle({ mountain, onTerrain, sheetClosed }: StageTitleProps) {
	const titleRef = useRef<HTMLDivElement>(null);
	const away = useTitleAway(titleRef, onTerrain ? mountain.slug : undefined, sheetClosed);
	const system = useUnitSystem();
	const locale = useLocale();
	if (!onTerrain) return null;

	const { name, elevationMeters, continent, countries, region } = mountain;
	const place = formatPlaceParts(continent, countries, region, locale);

	return (
		<div
			ref={titleRef}
			className={styles.title}
			aria-hidden="true"
			data-stage-obstacle=""
			data-stage-title=""
			data-away={away ? '' : undefined}
		>
			<p
				className={styles.name}
				data-long={name.length > LONG_NAME || undefined}
				style={{ '--name-ems': nameEms(name) } as CSSProperties}
			>
				{name}
			</p>
			<p className={styles.meta}>
				<b>{formatElevation(elevationMeters, system, locale)}</b>
				<span>{place.join(', ')}</span>
			</p>
		</div>
	);
}
