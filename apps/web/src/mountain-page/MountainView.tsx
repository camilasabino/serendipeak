import Link from 'next/link';
import { useRef } from 'react';
import type { Mountain } from '../api/contract';
import { AtlasReturnLink } from '../atlas/AtlasReturnLink';
import { DISCOVERIES_COPY, DISCOVERIES_PATH } from '../discoveries/discoveriesCopy';
import { ExploreControl } from '../explore/ExploreControl';
import { useLocale } from '../i18n/LocaleContext';
import type { NearbyMountain } from '../nearby/findNearbyMountains';
import { NearbyMountains } from '../nearby/NearbyMountains';
import { ContourMotif } from '../shell/ContourMotif';
import { CLOSING_CONTOURS } from '../shell/contourPatterns';
import { DETAILS_PANEL_ID } from './detailsCopy';
import { MountainInfoPanel } from './MountainInfoPanel';
import styles from './MountainView.module.css';
import { MountainPhoto } from './MountainPhoto';
import { ShareControl } from './ShareControl';
import { useSheetScrollReset } from './sheetScroll';
import { mountainShare } from './socialMetadata';
import { PAGE_COPY, previewNotice } from './pageCopy';

interface MountainViewProps {
	mountain: Mountain;
	daily: boolean;
	preview?: boolean;
	siteOrigin?: string | null;
	nearby?: readonly NearbyMountain[];
}

export function MountainView({
	mountain,
	daily,
	preview = false,
	siteOrigin = null,
	nearby = []
}: MountainViewProps) {
	const { primaryImage } = mountain;
	const sheet = useRef<HTMLDivElement>(null);
	useSheetScrollReset(sheet, mountain.slug);
	const locale = useLocale();

	const share = preview ? undefined : mountainShare(mountain.slug, siteOrigin, locale);
	const runningHead = !daily && !preview && <AtlasReturnLink />;

	return (
		<div id={DETAILS_PANEL_ID} ref={sheet} className={`${styles.sheet} ${styles.page}`}>
			{(runningHead || share) && (
				<div className={styles.runhead}>
					{runningHead}
					{share && <ShareControl key={mountain.slug} title={mountain.name} share={share} />}
				</div>
			)}
			{preview && <PreviewNote mountain={mountain} />}
			<MountainInfoPanel
				mountain={mountain}
				plate={primaryImage && <MountainPhoto image={primaryImage} mountainName={mountain.name} />}
				action={<ExploreControl slug={mountain.slug} />}
				related={<NearbyMountains mountains={nearby} />}
			/>
			{daily && (
				<div className={styles.closing}>
					<ContourMotif pattern={CLOSING_CONTOURS} level="index" className={styles.closingMotif} />
					<p className={styles.cue}>{PAGE_COPY[locale].dailyCue}</p>
					<p className={styles.closingNote}>{PAGE_COPY[locale].dailyClosingNote}</p>
					<Link className={styles.closingLink} href={DISCOVERIES_PATH}>
						{DISCOVERIES_COPY[locale].linkLabel}
						<span aria-hidden="true"> →</span>
					</Link>
				</div>
			)}
		</div>
	);
}

function PreviewNote({ mountain }: { mountain: Mountain }) {
	const { headline, details } = previewNotice(mountain);

	return (
		<div className={styles.preview} role="note" lang="en">
			<p className={styles.previewHeadline}>{headline}</p>
			{details.length > 0 && (
				<ul className={styles.previewDetails}>
					{details.map((detail) => (
						<li key={detail}>{detail}</li>
					))}
				</ul>
			)}
		</div>
	);
}
