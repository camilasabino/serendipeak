import Head from 'next/head';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { PastDiscoveriesPage } from '../api/contract';
import { mountainHref } from '../explore/navigate';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import { documentTitle, TODAY_PATH } from '../mountain-page/pageCopy';
import { sitePageDescriptor, socialTags } from '../mountain-page/socialMetadata';
import { isDrawn, smallPlanUrl } from '../relief/reliefs';
import { groupByMonth, placeOfArchived, type ArchiveDay, type ArchiveMonth } from './archiveMonths';
import { archiveHref } from './archiveQuery';
import styles from './DiscoveriesPage.module.css';
import { DISCOVERIES_COPY, DISCOVERIES_PATH } from './discoveriesCopy';
import type { ArchiveView } from './loadDiscoveriesPage';
import { alternateLinks } from '../seo/alternateLinks';
import type { LanguageAlternate } from '../seo/languageLinks';

export interface DiscoveriesPageProps {
	archive: ArchiveView;
	/** Absent when the site origin is not configured, and on every page but the newest. */
	canonicalUrl: string | null;
	siteOrigin: string | null;
	alternates?: LanguageAlternate[];
}

function DayEntry({ day, leads }: { day: ArchiveDay; leads: boolean }) {
	const { mountain } = day;
	const locale = useLocale();
	const copy = DISCOVERIES_COPY[locale];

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
				<Link
					className={isDrawn(mountain.slug) ? styles.entry : `${styles.entry} ${styles.undrawn}`}
					href={mountainHref(mountain.slug)}
				>
					{isDrawn(mountain.slug) && (
						// eslint-disable-next-line @next/next/no-img-element -- static artwork, already sized and encoded
						<img
							className={styles.relief}
							src={smallPlanUrl(mountain.slug)}
							width={384}
							height={384}
							alt=""
							// On a phone the first drawing is the largest thing on arrival, so it cannot wait.
							loading={leads ? 'eager' : 'lazy'}
							fetchPriority={leads ? 'high' : undefined}
							decoding="async"
						/>
					)}
					<span className={styles.name}>{mountain.name}</span>
					<span className={styles.place}>{placeOfArchived(mountain, locale)}</span>
					<svg className={styles.arrow} viewBox="0 0 16 16" aria-hidden="true" focusable="false">
						<path d="M3 8h9.5M8.5 4l4 4-4 4" />
					</svg>
				</Link>
			) : (
				<span className={`${styles.entry} ${styles.undrawn} ${styles.unlisted}`}>
					<span className={styles.name}>{copy.unlistedEntry}</span>
					<span className={styles.place}>{copy.unlistedDetail}</span>
				</span>
			)}
		</li>
	);
}

function MonthSection({ month, leads }: { month: ArchiveMonth; leads: boolean }) {
	const headingId = `month-${month.key}`;

	return (
		<section className={styles.month} aria-labelledby={headingId}>
			<h2 id={headingId} className={styles.monthHeading}>
				{month.label}
			</h2>
			<ol className={styles.days}>
				{month.days.map((day, index) => (
					<DayEntry key={day.date} day={day} leads={leads && index === 0} />
				))}
			</ol>
		</section>
	);
}

function Pagination({ before, nextBefore }: { before: string | null; nextBefore: string | null }) {
	const copy = useCopy(DISCOVERIES_COPY);

	if (before === null && nextBefore === null) {
		return null;
	}

	return (
		<nav className={styles.pager} aria-label={copy.paginationLabel}>
			{before !== null && (
				<Link className={styles.pageLink} href={archiveHref()}>
					<span aria-hidden="true">← </span>
					{copy.newest}
				</Link>
			)}
			{nextBefore !== null && (
				<Link
					className={`${styles.pageLink} ${styles.older}`}
					href={archiveHref(nextBefore)}
					rel="next"
				>
					{copy.older}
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
	const locale = useLocale();
	const copy = DISCOVERIES_COPY[locale];
	const months = groupByMonth(page.discoveries, locale);

	if (months.length === 0) {
		return before === null ? (
			<Notice title={copy.emptyTitle} message={copy.emptyMessage}>
				<Link className={styles.pageLink} href={TODAY_PATH}>
					{copy.todayAction}
				</Link>
			</Notice>
		) : (
			<Notice title={copy.noOlderTitle} message={copy.noOlderMessage}>
				<Link className={styles.pageLink} href={archiveHref()}>
					{copy.newest}
				</Link>
			</Notice>
		);
	}

	return (
		<>
			{months.map((month, index) => (
				<MonthSection key={month.key} month={month} leads={index === 0} />
			))}
			<Pagination before={before} nextBefore={page.nextBefore} />
		</>
	);
}

export function DiscoveriesPage({
	archive,
	canonicalUrl,
	siteOrigin,
	alternates = []
}: DiscoveriesPageProps) {
	const locale = useLocale();
	// Only the newest page is meant for search results; older pages are reached through it and
	// stay followable so crawlers still find every mountain they link to.
	const olderPage = archive.before !== null;
	const copy = useCopy(DISCOVERIES_COPY);

	return (
		<>
			<Head>
				<title>{documentTitle(copy.heading)}</title>
				{canonicalUrl ? (
					socialTags(
						sitePageDescriptor(
							{ path: DISCOVERIES_PATH, title: copy.heading, description: copy.description },
							siteOrigin,
							locale
						),
						locale,
						alternates
					)
				) : (
					<meta key="description" name="description" content={copy.description} />
				)}
				{alternateLinks(alternates)}
				{olderPage && <meta name="robots" content="noindex, follow" />}
			</Head>
			<main className={styles.page}>
				<div className={styles.column}>
					<header className={styles.intro}>
						<p className={styles.eyebrow}>{copy.eyebrow}</p>
						<h1 className={styles.title}>{copy.heading}</h1>
						<p className={styles.lede}>{copy.lede}</p>
					</header>
					{archive.kind === 'page' ? (
						<ArchivePage page={archive.page} before={archive.before} />
					) : (
						<div role="alert">
							<Notice title={copy.loadFailedTitle} message={copy.loadFailedMessage}>
								<Link className={styles.pageLink} href={archiveHref(archive.before ?? undefined)}>
									{copy.retry}
								</Link>
							</Notice>
						</div>
					)}
				</div>
			</main>
		</>
	);
}
