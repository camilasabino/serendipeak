import Head from 'next/head';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { PastDiscoveriesPage } from '../api/contract';
import { mountainHref } from '../explore/navigate';
import { TODAY_PATH } from '../mountain-page/pageCopy';
import { groupByMonth, placeOfArchived, type ArchiveDay, type ArchiveMonth } from './archiveMonths';
import { archiveHref } from './archiveQuery';
import styles from './DiscoveriesPage.module.css';
import {
	DISCOVERIES_DESCRIPTION,
	DISCOVERIES_EYEBROW,
	DISCOVERIES_HEADING,
	DISCOVERIES_LEDE,
	DISCOVERIES_TITLE,
	EMPTY_MESSAGE,
	EMPTY_TITLE,
	LOAD_FAILED_MESSAGE,
	LOAD_FAILED_TITLE,
	NEWEST_LABEL,
	NO_OLDER_MESSAGE,
	NO_OLDER_TITLE,
	OLDER_LABEL,
	PAGINATION_LABEL,
	RETRY_LABEL,
	TODAY_ACTION_LABEL,
	UNLISTED_DETAIL,
	UNLISTED_ENTRY
} from './discoveriesCopy';
import type { ArchiveView } from './loadDiscoveriesPage';

export interface DiscoveriesPageProps {
	archive: ArchiveView;
	/** Absent when the site origin is not configured, and on every page but the newest. */
	canonicalUrl: string | null;
}

function DayEntry({ day }: { day: ArchiveDay }) {
	const { mountain } = day;

	return (
		<li className={styles.day}>
			<time className={styles.date} dateTime={day.date}>
				<span className={styles.dayOfMonth} aria-hidden="true">
					{day.dayOfMonth}
				</span>
				<span className={styles.weekday} aria-hidden="true">
					{day.weekday}
				</span>
				<span className={styles.hidden}>{day.fullDate}</span>
			</time>
			{mountain ? (
				<Link className={styles.entry} href={mountainHref(mountain.slug)}>
					<span className={styles.name}>{mountain.name}</span>
					<span className={styles.place}>{placeOfArchived(mountain)}</span>
					<svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
						<path d="M3 8h9.5M8.5 4l4 4-4 4" />
					</svg>
				</Link>
			) : (
				<span className={`${styles.entry} ${styles.unlisted}`}>
					<span className={styles.name}>{UNLISTED_ENTRY}</span>
					<span className={styles.place}>{UNLISTED_DETAIL}</span>
				</span>
			)}
		</li>
	);
}

function MonthSection({ month }: { month: ArchiveMonth }) {
	const headingId = `month-${month.key}`;

	return (
		<section className={styles.month} aria-labelledby={headingId}>
			<h2 id={headingId} className={styles.monthHeading}>
				{month.label}
			</h2>
			<ol className={styles.days}>
				{month.days.map((day) => (
					<DayEntry key={day.date} day={day} />
				))}
			</ol>
		</section>
	);
}

function Pagination({ before, nextBefore }: { before: string | null; nextBefore: string | null }) {
	if (before === null && nextBefore === null) {
		return null;
	}

	return (
		<nav className={styles.pager} aria-label={PAGINATION_LABEL}>
			{before !== null && (
				<Link className={styles.pageLink} href={archiveHref()}>
					<span aria-hidden="true">← </span>
					{NEWEST_LABEL}
				</Link>
			)}
			{nextBefore !== null && (
				<Link
					className={`${styles.pageLink} ${styles.older}`}
					href={archiveHref(nextBefore)}
					rel="next"
				>
					{OLDER_LABEL}
					<span aria-hidden="true"> →</span>
				</Link>
			)}
		</nav>
	);
}

function Notice({
	title,
	message,
	children
}: {
	title: string;
	message: string;
	children: ReactNode;
}) {
	return (
		<section className={styles.notice} aria-labelledby="archive-notice">
			<h2 id="archive-notice" className={styles.noticeTitle}>
				{title}
			</h2>
			<p className={styles.noticeMessage}>{message}</p>
			<div className={styles.noticeActions}>{children}</div>
		</section>
	);
}

function ArchivePage({ page, before }: { page: PastDiscoveriesPage; before: string | null }) {
	const months = groupByMonth(page.discoveries);

	if (months.length === 0) {
		return before === null ? (
			<Notice title={EMPTY_TITLE} message={EMPTY_MESSAGE}>
				<Link className={styles.pageLink} href={TODAY_PATH}>
					{TODAY_ACTION_LABEL}
				</Link>
			</Notice>
		) : (
			<Notice title={NO_OLDER_TITLE} message={NO_OLDER_MESSAGE}>
				<Link className={styles.pageLink} href={archiveHref()}>
					{NEWEST_LABEL}
				</Link>
			</Notice>
		);
	}

	return (
		<>
			{months.map((month) => (
				<MonthSection key={month.key} month={month} />
			))}
			<Pagination before={before} nextBefore={page.nextBefore} />
		</>
	);
}

export function DiscoveriesPage({ archive, canonicalUrl }: DiscoveriesPageProps) {
	// Only the newest page is meant for search results; older pages are reached through it and
	// stay followable so crawlers still find every mountain they link to.
	const olderPage = archive.before !== null;

	return (
		<>
			<Head>
				<title>{DISCOVERIES_TITLE}</title>
				<meta name="description" content={DISCOVERIES_DESCRIPTION} />
				{canonicalUrl && <link rel="canonical" href={canonicalUrl} />}
				{olderPage && <meta name="robots" content="noindex, follow" />}
			</Head>
			<main className={styles.page}>
				<div className={styles.column}>
					<header className={styles.intro}>
						<p className={styles.eyebrow}>{DISCOVERIES_EYEBROW}</p>
						<h1 className={styles.title}>{DISCOVERIES_HEADING}</h1>
						<p className={styles.lede}>{DISCOVERIES_LEDE}</p>
					</header>
					{archive.kind === 'page' ? (
						<ArchivePage page={archive.page} before={archive.before} />
					) : (
						<div role="alert">
							<Notice title={LOAD_FAILED_TITLE} message={LOAD_FAILED_MESSAGE}>
								<Link className={styles.pageLink} href={archiveHref(archive.before ?? undefined)}>
									{RETRY_LABEL}
								</Link>
							</Notice>
						</div>
					)}
				</div>
			</main>
		</>
	);
}
