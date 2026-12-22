import { createServerMountainApi } from '../../api/serverMountainApi';
import { siteOriginProp } from '../../config/siteOrigin';
import { isServed, readLocaleStages } from '../../i18n/availability';
import { localeOf } from '../../i18n/locales';
import { withLanguages } from '../../i18n/withLanguages';
import {
	applyPageLoad,
	applyPermanentRedirect,
	type MountainPageProps
} from '../../mountain-page/applyPageLoad';
import { hasPublishedTranslation } from '../../mountain-page/contentLanguage';
import { loadMountainRoute } from '../../mountain-page/loadMountainRoute';
import { MountainPageView } from '../../mountain-page/MountainPageView';
import { isPermanentRedirect } from '../../mountain-page/pageModel';
import { alternatesForPage } from '../../seo/mountainPageSeo';
import { loadNearbyFor } from '../../nearby/loadNearbyMountains';

export const getServerSideProps = withLanguages<MountainPageProps>(
	async ({ params, res, locale, preview, previewData }) => {
		const slug = params?.slug;
		if (typeof slug !== 'string') {
			return { notFound: true };
		}

		const api = createServerMountainApi();
		const pageLocale = localeOf(locale);
		// The proxy lets a request for a language that is off through when it carries Preview Mode
		// cookies, which it cannot check. This is where they are: the page exists for that request
		// only if the mountain API accepts the grant, and otherwise it does not exist at all.
		const load = await loadMountainRoute(api, {
			slug,
			locale: pageLocale,
			preview: preview === true,
			previewData,
			languageServed: isServed(pageLocale, readLocaleStages(process.env))
		});

		if (load === undefined) {
			res.setHeader('Cache-Control', 'no-store');
			return { notFound: true };
		}

		if (isPermanentRedirect(load)) {
			return applyPermanentRedirect(res, load, pageLocale);
		}

		const { props } = applyPageLoad(res, load);
		const [nearby, alternates] = await Promise.all([
			loadNearbyFor(api, props.model, pageLocale),
			alternatesForPage(api, props.model, pageLocale, process.env)
		]);

		return { props: { ...props, nearby, siteOrigin: siteOriginProp(), alternates } };
	},
	// A private preview is kept out by its own response; a failure is not a page.
	({ model }, locale) =>
		model.kind !== 'mountain' ||
		model.preview === true ||
		hasPublishedTranslation(model.mountain, locale)
);

// The same component for every mountain route, so React keeps the sheet, and the Explore control in
// it, mounted while a visitor explores from Today to a permalink and on to the next mountain.
export default MountainPageView;
