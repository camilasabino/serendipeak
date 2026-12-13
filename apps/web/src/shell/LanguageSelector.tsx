import Link from 'next/link';
import { useRouter } from 'next/router';
import type { MouseEvent } from 'react';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import { rememberLocale } from '../i18n/localePreference';
import { LANGUAGE_ABBREVIATIONS, LANGUAGE_NAMES, type Locale } from '../i18n/locales';
import { useHydrated } from '../useHydrated';
import { HEADER_COPY } from './headerCopy';
import styles from './Segmented.module.css';

// Prerendered once and served for every address that has no page, or that failed.
const PRERENDERED_ROUTES: readonly string[] = ['/404', '/500'];

interface LanguageSelectorProps {
	choices: readonly Locale[];
}

/**
 * The same page in another language. Each choice is a link to that page's own address, so it
 * works without script, opens in a new tab and is announced as navigation. A client navigation
 * keeps the app, and with it the stage, its mode and the atlas's view; the address carries the
 * page, the mountain and every query parameter. The fragment is left out: it marks a place in the
 * text the page had, not a part of the page's identity.
 */
export function LanguageSelector({ choices }: LanguageSelectorProps) {
	const { asPath, isReady, pathname } = useRouter();
	const current = useLocale();
	const copy = useCopy(HEADER_COPY);
	const hydrated = useHydrated();
	// The server cannot know which address a prerendered error page will answer, yet without
	// a query the router already reports it as ready while hydrating. React keeps the server's
	// attributes on a mismatch, so the first client render names the route, as the server did, and
	// the visited address follows in the next one.
	const addressUnknown = !isReady || (PRERENDERED_ROUTES.includes(pathname) && !hydrated);
	const address = addressUnknown ? pathname : asPath;
	const [href = address] = address.split('#');

	const choose = (locale: Locale) => (event: MouseEvent<HTMLAnchorElement>) => {
		if (locale === current) {
			event.preventDefault();
			return;
		}
		rememberLocale(locale);
	};

	return (
		<div className={styles.group} role="group" aria-label={copy.language}>
			{choices.map((locale) => (
				<Link
					key={locale}
					className={styles.option}
					href={href}
					locale={locale}
					scroll={false}
					prefetch={false}
					lang={locale}
					hrefLang={locale}
					aria-label={LANGUAGE_NAMES[locale]}
					aria-current={locale === current ? 'true' : undefined}
					onClick={choose(locale)}
				>
					{LANGUAGE_ABBREVIATIONS[locale]}
				</Link>
			))}
		</div>
	);
}
