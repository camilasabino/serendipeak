import type { ReactElement } from 'react';
import type { LanguageAlternate } from './languageLinks';

// Every tag has a key so that navigating between pages replaces the previous page's links.
export function alternateLinks(alternates: readonly LanguageAlternate[]): ReactElement[] {
	return alternates.map(({ hrefLang, href }) => (
		<link key={`alternate-${hrefLang}`} rel="alternate" hrefLang={hrefLang} href={href} />
	));
}
