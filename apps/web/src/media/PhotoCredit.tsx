import type { MountainImage } from '../api/contract';
import { useCopy } from '../i18n/catalog';
import { ExternalLink } from '../links/ExternalLink';
import styles from './PhotoCredit.module.css';
import { PHOTO_COPY } from './photoCopy';

export function PhotoCredit({
	image
}: {
	image: Pick<MountainImage, 'author' | 'sourcePageUrl' | 'license' | 'licenseUrl'>;
}) {
	const { author, sourcePageUrl, license, licenseUrl } = image;
	const { photoBy } = useCopy(PHOTO_COPY);

	return (
		<>
			<span>
				{photoBy}{' '}
				{sourcePageUrl ? <ExternalLink href={sourcePageUrl}>{author}</ExternalLink> : author}
			</span>
			{license && (
				<>
					<span className={styles.separator} aria-hidden="true">
						·
					</span>
					<span>
						{licenseUrl ? <ExternalLink href={licenseUrl}>{license}</ExternalLink> : license}
					</span>
				</>
			)}
		</>
	);
}
