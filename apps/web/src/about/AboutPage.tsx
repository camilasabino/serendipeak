import Head from 'next/head';
import Link from 'next/link';
import { ATLAS_PATH } from '../atlas/atlasQuery';
import { useCopy } from '../i18n/catalog';
import { ExternalLink } from '../links/ExternalLink';
import { PORTFOLIO_URL } from '../links/portfolioUrl';
import { ReliefMotif } from '../relief/ReliefMotif';
import { RELIEF_SOURCE_URL } from '../relief/reliefCopy';
import styles from './AboutPage.module.css';
import {
	ABOUT_COPY,
	ABOUT_PATH,
	BEHIND_AUTHOR,
	RELIEF_SOURCE,
	SKY_BOX_SOURCE,
	SKY_BOX_SOURCE_URL
} from './aboutCopy';
import { alternateLinks } from '../seo/alternateLinks';
import type { LanguageAlternate } from '../seo/languageLinks';
import { useLocale } from '../i18n/LocaleContext';
import { sitePageDescriptor, socialTags } from '../mountain-page/socialMetadata';

function BehindParagraph({ text }: { text: string }) {
	const authorUrl = useCopy(PORTFOLIO_URL);
	const [before, after] = text.split(BEHIND_AUTHOR);

	if (after === undefined) {
		return <p>{text}</p>;
	}

	return (
		<p>
			{before}
			<ExternalLink className={styles.author} href={authorUrl}>
				{BEHIND_AUTHOR}
			</ExternalLink>
			{after}
		</p>
	);
}

/** A credit's sentence with the source it names as the link. */
function Credit({ text, source, href }: { text: string; source: string; href: string }) {
	const [before, after] = text.split(source);

	if (after === undefined) {
		return <p>{text}</p>;
	}

	return (
		<p>
			{before}
			<ExternalLink className={styles.creditLink} href={href}>
				{source}
			</ExternalLink>
			{after}
		</p>
	);
}

export interface AboutPageProps {
	/** Absent when the site origin is not configured; no absolute URL is then published. */
	siteOrigin: string | null;
	alternates?: LanguageAlternate[];
}

export function AboutPage({ siteOrigin, alternates = [] }: AboutPageProps) {
	const copy = useCopy(ABOUT_COPY);
	const locale = useLocale();
	const social = sitePageDescriptor(
		{ path: ABOUT_PATH, title: copy.title, description: copy.description },
		siteOrigin,
		locale
	);

	return (
		<>
			<Head>
				<title>{copy.title}</title>
				{socialTags(social, locale, alternates)}
				{alternateLinks(alternates)}
			</Head>
			<main className={styles.page}>
				<ReliefMotif className={styles.motif} />
				<div className={styles.column}>
					<div className={styles.intro}>
						<p className={styles.eyebrow}>{copy.eyebrow}</p>
						<h1 className={styles.title}>{copy.heading}</h1>
						{copy.lede.map((paragraph) => (
							<p key={paragraph} className={styles.lede}>
								{paragraph}
							</p>
						))}
						<div className={styles.actions}>
							<Link className={styles.action} href="/">
								{copy.todayAction}
							</Link>
							<Link className={`${styles.action} ${styles.secondary}`} href={ATLAS_PATH}>
								{copy.atlasAction}
							</Link>
						</div>
					</div>

					<section className={styles.section} aria-labelledby="about-experience">
						<h2 id="about-experience" className={styles.heading}>
							{copy.experienceHeading}
						</h2>
						<dl className={styles.features}>
							{copy.experience.map(({ name, description }) => (
								<div key={name} className={styles.feature}>
									<dt>{name}</dt>
									<dd>{description}</dd>
								</div>
							))}
						</dl>
					</section>

					<section className={styles.section} aria-labelledby="about-love">
						<h2 id="about-love" className={styles.heading}>
							{copy.loveHeading}
						</h2>
						<div className={styles.prose}>
							{copy.love.map((paragraph) => (
								<p key={paragraph}>{paragraph}</p>
							))}
						</div>
					</section>

					<section className={styles.behind} aria-labelledby="about-behind">
						<div className={styles.story}>
							<p className={styles.eyebrow}>{copy.behindEyebrow}</p>
							<h2 id="about-behind" className={styles.behindHeading}>
								{copy.behindHeading}
							</h2>
						</div>
						<div className={styles.behindProse}>
							{copy.behind.map((paragraph) => (
								<BehindParagraph key={paragraph} text={paragraph} />
							))}
						</div>
						<div className={styles.ascent}>
							{copy.photos.map((photo) => (
								<figure key={photo.src} className={styles.step}>
									{/* eslint-disable-next-line @next/next/no-img-element -- static WebP derivatives with explicit srcset */}
									<img
										src={photo.src}
										srcSet={photo.srcSet}
										sizes="(min-width: 44rem) 20rem, 60vw"
										width={photo.width}
										height={photo.height}
										alt={photo.alt}
										loading="lazy"
										decoding="async"
									/>
								</figure>
							))}
						</div>
					</section>

					<footer className={styles.credits}>
						<p className={styles.creditsLabel}>{copy.creditsLabel}</p>
						<Credit text={copy.reliefCredit} source={RELIEF_SOURCE} href={RELIEF_SOURCE_URL} />
						<Credit text={copy.skyBoxCredit} source={SKY_BOX_SOURCE} href={SKY_BOX_SOURCE_URL} />
					</footer>
				</div>
			</main>
		</>
	);
}
