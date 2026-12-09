import type { ReactNode } from 'react';
import type { Locale } from '../i18n/locales';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import styles from './SiteShell.module.css';

interface SiteShellProps {
	layout: 'split' | 'plain';
	year: number;
	pathname?: string;
	languages?: readonly Locale[];
	/** Gives the details column's width to the stage, header and footer; only a split layout has one. */
	detailsCollapsed?: boolean;
	children: ReactNode;
}

export function SiteShell({
	layout,
	year,
	pathname,
	languages,
	detailsCollapsed = false,
	children
}: SiteShellProps) {
	return (
		<div
			className={layout === 'split' ? `${styles.shell} ${styles.split}` : styles.shell}
			data-details={layout === 'split' && detailsCollapsed ? 'collapsed' : undefined}
		>
			<SiteHeader pathname={pathname} languages={languages} />
			{children}
			<SiteFooter year={year} />
		</div>
	);
}
