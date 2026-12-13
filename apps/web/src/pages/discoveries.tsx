import { createServerMountainApi } from '../api/serverMountainApi';
import { readCursor } from '../discoveries/archiveQuery';
import { DiscoveriesPage, type DiscoveriesPageProps } from '../discoveries/DiscoveriesPage';
import { DISCOVERIES_PATH } from '../discoveries/discoveriesCopy';
import { loadDiscoveriesPage } from '../discoveries/loadDiscoveriesPage';
import { localeOf } from '../i18n/locales';
import { withLanguages } from '../i18n/withLanguages';
import { NO_SEO, pageSeo } from '../seo/pageSeo';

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

		// Older pages are not offered to search, so only the newest names a canonical address, and
		// an archive that could not be read is no page at all.
		const seo =
			load.view.kind === 'page' && load.view.before === null
				? pageSeo(DISCOVERIES_PATH, localeOf(locale), process.env)
				: NO_SEO;

		return { props: { archive: load.view, ...seo } };
	}
);

export default DiscoveriesPage;
