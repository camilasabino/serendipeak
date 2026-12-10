import { createServerMountainApi } from '../api/serverMountainApi';
import { siteOriginProp } from '../config/siteOrigin';
import { localeOf } from '../i18n/locales';
import { withLanguages } from '../i18n/withLanguages';
import { applyPageLoad, type MountainPageProps } from '../mountain-page/applyPageLoad';
import { loadDailyPage } from '../mountain-page/loadDailyPage';
import { MountainPageView } from '../mountain-page/MountainPageView';
import { loadNearbyFor } from '../nearby/loadNearbyMountains';

export const getServerSideProps = withLanguages<MountainPageProps>(async ({ res, locale }) => {
	const api = createServerMountainApi();
	const pageLocale = localeOf(locale);
	const load = await loadDailyPage(api, pageLocale);

	const { props } = applyPageLoad(res, load);
	const nearby = await loadNearbyFor(api, props.model, pageLocale);

	return { props: { ...props, nearby, siteOrigin: siteOriginProp() } };
});

// The same component for every mountain route, so React keeps the sheet, and the Explore control in
// it, mounted while a visitor explores from Today to a permalink and on to the next mountain.
export default MountainPageView;
