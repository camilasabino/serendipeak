import Link from 'next/link';
import { ABOUT_PATH } from '../about/aboutCopy';
import { ATLAS_PATH } from '../atlas/atlasQuery';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import type { Locale } from '../i18n/locales';
import { TODAY_PATH } from '../mountain-page/pageCopy';
import { SearchControl } from '../search/SearchControl';
import { unitSystemsFor } from '../units/localeUnits';
import { UNIT_COPY } from '../units/unitCopy';
import { UnitSelector } from '../units/UnitSelector';
import { BrandSymbol, BrandWordmark } from './BrandLogo';
import { HeaderMenu } from './HeaderMenu';
import { HEADER_COPY } from './headerCopy';
import { LanguageSelector } from './LanguageSelector';
import styles from './SiteHeader.module.css';

interface SiteHeaderProps {
	pathname?: string;
	/** The languages the page is offered in; none hides the language selector. */
	languages?: readonly Locale[];
}

export function SiteHeader({ pathname, languages = [] }: SiteHeaderProps) {
	const copy = useCopy(HEADER_COPY);
	const units = useCopy(UNIT_COPY);
	const offersLanguages = languages.length > 0;
	const offersUnits = unitSystemsFor(useLocale()).length > 1;

	return (
		<header
			className={styles.header}
			data-languages={offersLanguages || undefined}
			data-units={offersUnits || undefined}
		>
			<Link className={styles.brand} href={TODAY_PATH} aria-label={copy.home}>
				<BrandSymbol className={styles.symbol} />
				<BrandWordmark className={styles.wordmark} />
			</Link>
			<nav className={styles.nav} aria-label={copy.primaryNavigation}>
				<SearchControl />
				<HeaderMenu>
					<div className={styles.links}>
						<Link
							className={styles.link}
							href={TODAY_PATH}
							aria-current={pathname === TODAY_PATH ? 'page' : undefined}
						>
							{copy.today}
						</Link>
						<Link
							className={styles.link}
							href={ATLAS_PATH}
							aria-current={pathname === ATLAS_PATH ? 'page' : undefined}
						>
							{copy.atlas}
						</Link>
						<Link
							className={styles.link}
							href={ABOUT_PATH}
							aria-current={pathname === ABOUT_PATH ? 'page' : undefined}
						>
							{copy.about}
						</Link>
					</div>
					{offersUnits && (
						<div className={styles.setting}>
							<span className={styles.settingLabel} aria-hidden="true">
								{units.group}
							</span>
							<UnitSelector />
						</div>
					)}
					{offersLanguages && (
						<div className={styles.setting}>
							<span className={styles.settingLabel} aria-hidden="true">
								{copy.language}
							</span>
							<LanguageSelector choices={languages} />
						</div>
					)}
				</HeaderMenu>
			</nav>
		</header>
	);
}
