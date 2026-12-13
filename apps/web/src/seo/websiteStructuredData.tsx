import type { ReactElement } from 'react';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { SITE_NAME } from '../mountain-page/pageCopy';
import { localizedUrl } from './languageLinks';

export function websiteJsonLd(origin: string, locale: Locale = DEFAULT_LOCALE): string {
	const data = {
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: SITE_NAME,
		url: localizedUrl(origin, '/', locale),
		inLanguage: locale
	};

	// "<" is escaped so no value can close the script element early.
	return JSON.stringify(data).replace(/</g, '\\u003c');
}

export function websiteStructuredData(
	origin: string | null,
	locale: Locale = DEFAULT_LOCALE
): ReactElement | null {
	if (origin === null) {
		return null;
	}

	return (
		<script
			key="website-jsonld"
			type="application/ld+json"
			dangerouslySetInnerHTML={{ __html: websiteJsonLd(origin, locale) }}
		/>
	);
}
