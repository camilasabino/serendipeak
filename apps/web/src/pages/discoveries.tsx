import { createServerMountainApi } from '../api/serverMountainApi';
import { canonicalUrl } from '../config/siteOrigin';
import { readCursor } from '../discoveries/archiveQuery';
import { DiscoveriesPage, type DiscoveriesPageProps } from '../discoveries/DiscoveriesPage';
import { DISCOVERIES_PATH } from '../discoveries/discoveriesCopy';
import { loadDiscoveriesPage } from '../discoveries/loadDiscoveriesPage';
import { localeOf } from '../i18n/locales';
import { withLanguages } from '../i18n/withLanguages';

export const getServerSideProps = withLanguages<DiscoveriesPageProps>(
	async ({ res, query, locale }) => {
		const load = await loadDiscoveriesPage(
			createServerMountainApi(),
			readCursor(query),
			localeOf(locale)
		);
		if (load.kind === 'not-found') {
			return { notFound: true };
		}

		res.statusCode = load.status;
		res.setHeader('Cache-Control', load.cacheControl);

		return {
			props: {
				archive: load.view,
				// Older pages are not offered to search, so only the newest names a canonical address.
				canonicalUrl:
					load.view.before === null
						? canonicalUrl(DISCOVERIES_PATH, { SITE_ORIGIN: process.env.SITE_ORIGIN })
						: null
			}
		};
	}
);

export default DiscoveriesPage;
