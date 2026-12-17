import Head from 'next/head';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import { sitePageDescriptor, socialTags } from '../mountain-page/socialMetadata';
import { ATLAS_PATH } from './atlasQuery';
import { ErrorView } from '../mountain-page/ErrorView';
import { documentTitle } from '../mountain-page/pageCopy';
import type { AtlasModel, ErrorModel } from '../mountain-page/pageModel';
import { ATLAS_COPY } from './atlasCopy';
import { AtlasPanel } from './AtlasPanel';
import { alternateLinks } from '../seo/alternateLinks';
import type { LanguageAlternate } from '../seo/languageLinks';

export interface AtlasPageProps {
	model: AtlasModel | ErrorModel;
	/** Absent when the site origin is not configured; no absolute URL is then published. */
	siteOrigin: string | null;
	alternates?: LanguageAlternate[];
}

// The canonical always names the bare atlas, whatever query the page was reached with.
export function AtlasPageView({ model, siteOrigin, alternates = [] }: AtlasPageProps) {
	const locale = useLocale();
	const copy = useCopy(ATLAS_COPY);

	if (model.kind === 'error') {
		return (
			<>
				<Head>
					<title>{documentTitle(copy.loadFailed.title)}</title>
				</Head>
				<ErrorView content={copy.loadFailed} />
			</>
		);
	}

	return (
		<>
			<Head>
				<title>{copy.title}</title>
				{socialTags(
					sitePageDescriptor(
						{ path: ATLAS_PATH, title: copy.title, description: copy.description },
						siteOrigin,
						locale
					),
					locale,
					alternates
				)}
				{alternateLinks(alternates)}
			</Head>
			<AtlasPanel mountains={model.mountains} />
		</>
	);
}
