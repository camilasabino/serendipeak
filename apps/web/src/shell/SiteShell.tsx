import type { ReactNode } from 'react';
import { SiteFooter } from './SiteFooter';
import { SiteHeader } from './SiteHeader';
import styles from './SiteShell.module.css';

interface SiteShellProps {
	layout: 'split' | 'plain';
	year: number;
	pathname?: string;
	/** Gives the details column's width to the stage, header and footer; only a split layout has one. */
	detailsCollapsed?: boolean;
	children: ReactNode;
}

export function SiteShell({
	layout,
	year,
	pathname,
	detailsCollapsed = false,
	children
}: SiteShellProps) {
	return (
		<div
			className={layout === 'split' ? `${styles.shell} ${styles.split}` : styles.shell}
			data-details={layout === 'split' && detailsCollapsed ? 'collapsed' : undefined}
		>
			<SiteHeader pathname={pathname} />
			{children}
			<SiteFooter year={year} />
		</div>
	);
}
