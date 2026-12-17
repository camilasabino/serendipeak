import type { ReactElement } from 'react';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { SITE_NAME } from '../mountain-page/pageCopy';
import { localizedUrl } from './languageLinks';

export function websiteJsonLd(origin: string): string {
	const data = {
		'@context': 'https://schema.org',
		'@type': 'WebSite',
		name: SITE_NAME,
		url: localizedUrl(origin, '/', DEFAULT_LOCALE)
	};

	// "<" is escaped so no value can close the script element early.
	return JSON.stringify(data).replace(/</g, '\\u003c');
}

// Google reads a site name from the root of the hostname only and does not support one for a
// subdirectory, so the other languages' home pages declare no site of their own.
export function websiteStructuredData(
	origin: string | null,
	locale: Locale = DEFAULT_LOCALE
): ReactElement | null {
	if (origin === null || locale !== DEFAULT_LOCALE) {
		return null;
	}

	return (
		<script
			key="website-jsonld"
			type="application/ld+json"
			dangerouslySetInnerHTML={{ __html: websiteJsonLd(origin) }}
		/>
	);
}
