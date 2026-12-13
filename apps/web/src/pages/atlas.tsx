import { createServerMountainApi } from '../api/serverMountainApi';
import { AtlasPageView, type AtlasPageProps } from '../atlas/AtlasPageView';
import { ATLAS_PATH, legacyRedirect } from '../atlas/atlasQuery';
import { loadAtlasPage } from '../atlas/loadAtlasPage';
import { localizedPath } from '../i18n/paths';
import { localeOf } from '../i18n/locales';
import { withLanguages } from '../i18n/withLanguages';
import { applyPageLoad } from '../mountain-page/applyPageLoad';
import { NO_SEO, pageSeo } from '../seo/pageSeo';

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
	// A failed load is no page to offer to search engines.
	const seo =
		props.model.kind === 'atlas' ? pageSeo(ATLAS_PATH, localeOf(locale), process.env) : NO_SEO;

	return { props: { ...props, ...seo } };
});

export default AtlasPageView;
