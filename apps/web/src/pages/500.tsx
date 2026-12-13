import Head from 'next/head';
import { useCopy } from '../i18n/catalog';
import { ErrorView } from '../mountain-page/ErrorView';
import { documentTitle, PAGE_COPY } from '../mountain-page/pageCopy';

// Prerendered in every language, like the not-found page, and served in the language of the
// address that failed. A failure that cannot name one is answered in the default language.
export default function ServerErrorPage() {
	const { serverError } = useCopy(PAGE_COPY);

	return (
		<>
			<Head>
				<title>{documentTitle(serverError.title)}</title>
				<meta key="robots" name="robots" content="noindex, nofollow" />
			</Head>
			<ErrorView content={serverError} />
		</>
	);
}
