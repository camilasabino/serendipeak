import { createServerMountainApi } from '../../api/serverMountainApi';
import { siteOriginProp } from '../../config/siteOrigin';
import { parsePreviewGrant } from '../../editorial/preview/previewGrant';
import { localeOf } from '../../i18n/locales';
import { withLanguages } from '../../i18n/withLanguages';
import {
	applyPageLoad,
	applyPermanentRedirect,
	type MountainPageProps
} from '../../mountain-page/applyPageLoad';
import { loadMountainPage } from '../../mountain-page/loadMountainPage';
import { loadMountainPreviewPage } from '../../mountain-page/loadMountainPreviewPage';
import { MountainPageView } from '../../mountain-page/MountainPageView';
import { isPermanentRedirect } from '../../mountain-page/pageModel';
import { loadNearbyFor } from '../../nearby/loadNearbyMountains';

export const getServerSideProps = withLanguages<MountainPageProps>(
	async ({ params, res, locale, preview, previewData }) => {
		const slug = params?.slug;
		if (typeof slug !== 'string') {
			return { notFound: true };
		}

		const api = createServerMountainApi();
		const pageLocale = localeOf(locale);
		// A draft preview is read in English only, whatever the page's language.
		const load = preview
			? await loadMountainPreviewPage(api, slug, parsePreviewGrant(previewData))
			: await loadMountainPage(api, slug, pageLocale);

		if (isPermanentRedirect(load)) {
			return applyPermanentRedirect(res, load, pageLocale);
		}

		const { props } = applyPageLoad(res, load);
		const nearby = await loadNearbyFor(api, props.model, pageLocale);

		return { props: { ...props, nearby, siteOrigin: siteOriginProp() } };
	}
);

// The same component for every mountain route, so React keeps the sheet, and the Explore control in
// it, mounted while a visitor explores from Today to a permalink and on to the next mountain.
export default MountainPageView;
