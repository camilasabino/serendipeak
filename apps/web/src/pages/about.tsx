import { ABOUT_PATH } from '../about/aboutCopy';
import { AboutPage, type AboutPageProps } from '../about/AboutPage';
import { localeOf } from '../i18n/locales';
import { withLanguages } from '../i18n/withLanguages';
import { pageSeo } from '../seo/pageSeo';

// Server-rendered because the origin is read at request time, not baked in at build. Next marks
// such a page uncacheable by default, so the page keeps the public lifetime a static page had.
const ABOUT_CACHE_CONTROL = 'public, max-age=0, s-maxage=300';

export const getServerSideProps = withLanguages<AboutPageProps>(async ({ res, locale }) => {
	res.setHeader('Cache-Control', ABOUT_CACHE_CONTROL);

	return { props: pageSeo(ABOUT_PATH, localeOf(locale), process.env) };
});

export default AboutPage;
