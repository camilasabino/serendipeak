import { createServerMountainApi } from '../api/serverMountainApi';
import { AtlasPageView, type AtlasPageProps } from '../atlas/AtlasPageView';
import { ATLAS_PATH, legacyRedirect } from '../atlas/atlasQuery';
import { loadAtlasPage } from '../atlas/loadAtlasPage';
import { canonicalUrl } from '../config/siteOrigin';
import { localizedPath } from '../i18n/paths';
import { localeOf } from '../i18n/locales';
import { withLanguages } from '../i18n/withLanguages';
import { applyPageLoad } from '../mountain-page/applyPageLoad';

export const getServerSideProps = withLanguages<AtlasPageProps>(async ({ res, query, locale }) => {
	const load = await loadAtlasPage(createServerMountainApi(), localeOf(locale));
	const destination = legacyRedirect(
		query,
		load.model.kind === 'atlas' ? load.model.mountains : undefined
	);
	if (destination) {
		// Next prefixes a redirect with the language of neither the request nor the destination.
		return {
			redirect: { destination: localizedPath(destination, localeOf(locale)), permanent: false }
		};
	}

	const { props } = applyPageLoad(res, load);
	return {
		props: {
			...props,
			canonicalUrl: canonicalUrl(ATLAS_PATH, { SITE_ORIGIN: process.env.SITE_ORIGIN })
		}
	};
});

export default AtlasPageView;
