import Link from 'next/link';
import { useRouter } from 'next/router';
import type { MouseEvent } from 'react';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import { rememberLocale } from '../i18n/localePreference';
import { LANGUAGE_ABBREVIATIONS, LANGUAGE_NAMES, type Locale } from '../i18n/locales';
import { HEADER_COPY } from './headerCopy';
import styles from './Segmented.module.css';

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
	// A static page, such as not-found, is rendered once for every address it answers, so until the
	// router is ready its address is the page's own route on the server and in the first client
	// render alike; the visited address follows in the next render.
	const address = isReady ? asPath : pathname;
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
