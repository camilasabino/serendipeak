import Head from 'next/head';
import { useCopy } from '../i18n/catalog';
import { ErrorView } from '../mountain-page/ErrorView';
import { documentTitle, PAGE_COPY } from '../mountain-page/pageCopy';

export default function NotFoundPage() {
	const { notFound } = useCopy(PAGE_COPY);

	return (
		<>
			<Head>
				<title>{documentTitle(notFound.title)}</title>
				<meta key="robots" name="robots" content="noindex, nofollow" />
			</Head>
			<ErrorView content={notFound} />
		</>
	);
}
