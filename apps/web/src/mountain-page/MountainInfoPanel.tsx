import {
	Fragment,
	useEffect,
	useId,
	useRef,
	useState,
	type CSSProperties,
	type ReactNode
} from 'react';
import type { Mountain } from '../api/contract';
import { useCopy } from '../i18n/catalog';
import { useLocale } from '../i18n/LocaleContext';
import { ExternalLink } from '../links/ExternalLink';
import { Engraving } from '../relief/Engraving';
import { Profile } from '../relief/Profile';
import { formatElevationValue } from '../formatElevation';
import { useUnitSystem } from '../units/UnitPreferenceContext';
import { elevationUnit } from '../units/unitSystem';
import {
	distinctCountryNames,
	formatCoordinates,
	formatCountries,
	formatPlaceParts,
	formatRegionPath,
	splitParagraphs
} from './format';
import { googleMapsUrl } from './googleMaps';
import { MOUNTAIN_HEADING_ID } from './focusMountainHeading';
import { editorialLanguage, untranslatedText } from './contentLanguage';
import { INFO_COPY } from './infoCopy';
import { hasLongWord, nameEms } from './nameWidth';
import styles from './MountainInfoPanel.module.css';
import { useStackedSheet, useTabletColumns } from './useStackedSheet';

interface MountainInfoPanelProps {
	mountain: Mountain;
	/** The photograph, placed between the place line and the lede. */
	plate?: ReactNode;
	/** Supplementary reading, on the way to the page's action. */
	related?: ReactNode;
	/** The page's primary action, the way onwards, so it closes the document. */
	action?: ReactNode;
}

/** First the mountain's story, then its geography, which the profile opens and measures. */
export function MountainInfoPanel({ mountain, plate, related, action }: MountainInfoPanelProps) {
	const { continent, coordinates, countries, region, summary, description } = mountain;
	const countryNames = distinctCountryNames(continent, countries);
	const locale = useLocale();
	const copy = INFO_COPY[locale];
	const formattedCoordinates = formatCoordinates(coordinates, locale);
	const untranslated = untranslatedText(mountain, locale);
	// Marks a text written in another language than the page's, so it is read aloud in its own.
	const langOf = (field: 'summary' | 'description') => {
		const language = editorialLanguage(mountain, field);
		return language === locale ? undefined : language;
	};

	const stacked = useStackedSheet();
	const tabletColumns = useTabletColumns();
	// In two columns the supplementary reading closes the geography's; on one, Explore comes first.
	const afterOnwards = stacked && !(tabletColumns && plate);
	const supplementary = related && (
		<div key="related" className={styles.related}>
			{related}
		</div>
	);
	const onwards = action && (
		<div key="action" className={styles.action}>
			{action}
		</div>
	);

	return (
		<>
			<div className={styles.masthead}>
				<Engraving slug={mountain.slug} />
				<h1
					id={MOUNTAIN_HEADING_ID}
					tabIndex={-1}
					className={styles.name}
					data-long-word={hasLongWord(mountain.name) || undefined}
					style={{ '--name-ems': nameEms(mountain.name) } as CSSProperties}
				>
					{mountain.name}
				</h1>
				<ElevationFigure meters={mountain.elevationMeters} />
				<PlaceLine parts={formatPlaceParts(continent, countries, region, locale)} />
			</div>
			<section aria-labelledby={MOUNTAIN_HEADING_ID} className={styles.body}>
				{/* One block where the photograph stands beside the text; elsewhere rows of the section. */}
				<div className={styles.columns}>
					{untranslated !== 'none' && (
						<p className={styles.untranslated}>{copy.untranslated[untranslated]}</p>
					)}
					{plate}
					{(summary || description) && (
						<div className={styles.story} data-story="">
							{summary && (
								<p className={styles.lede} lang={langOf('summary')}>
									{summary}
								</p>
							)}
							{description && (
								<Description key={mountain.slug} text={description} lang={langOf('description')} />
							)}
						</div>
					)}
					<div className={styles.geography}>
						<Profile key={mountain.slug} slug={mountain.slug} />
						<Facts>
							{region && <Fact term={copy.region}>{formatRegionPath(region)}</Fact>}
							{countryNames.length > 0 && (
								<Fact term={copy.countries(countryNames.length)}>
									{formatCountries(countryNames, locale)}
								</Fact>
							)}
							<Fact term={copy.continent}>{continent.name}</Fact>
							<Fact term={copy.coordinates}>
								<ExternalLink
									href={googleMapsUrl(coordinates.latitude, coordinates.longitude)}
									aria-label={copy.onGoogleMaps(formattedCoordinates)}
								>
									{formattedCoordinates}
								</ExternalLink>
							</Fact>
						</Facts>
					</div>
					{!afterOnwards && supplementary}
				</div>
				{/* The stylesheet places these two on screen; a keyboard has to meet them in that order. */}
				{onwards}
				{afterOnwards && supplementary}
			</section>
		</>
	);
}

function Description({ text, lang }: { text: string; lang: string | undefined }) {
	const [first, ...rest] = splitParagraphs(text);
	const [expanded, setExpanded] = useState(false);
	const moreId = useId();
	const toggle = useRef<HTMLButtonElement>(null);
	const copy = useCopy(INFO_COPY);
	const collapsedByVisitor = useRef(false);

	useEffect(() => {
		if (!collapsedByVisitor.current) return;
		collapsedByVisitor.current = false;
		// The control moves up when the text folds; keep it on screen without scrolling when it already is.
		toggle.current?.scrollIntoView({ block: 'nearest' });
	}, [expanded]);

	if (first === undefined) return null;

	return (
		<div className={styles.description}>
			<p lang={lang}>{first}</p>
			{rest.length > 0 && (
				<>
					<div id={moreId} hidden={!expanded} className={styles.more} lang={lang}>
						{rest.map((paragraph, index) => (
							<p key={index}>{paragraph}</p>
						))}
					</div>
					<button
						ref={toggle}
						type="button"
						className={styles.toggle}
						aria-expanded={expanded}
						aria-controls={moreId}
						onClick={() => {
							collapsedByVisitor.current = expanded;
							setExpanded(!expanded);
						}}
					>
						{expanded ? copy.showLess : copy.readMore}
					</button>
				</>
			)}
		</div>
	);
}

function ElevationFigure({ meters }: { meters: number }) {
	const system = useUnitSystem();
	const locale = useLocale();

	return (
		<p className={styles.figure}>
			<span className={styles.hidden}>{`${INFO_COPY[locale].elevation} `}</span>
			<span className={styles.num}>{formatElevationValue(meters, system, locale)}</span>{' '}
			<span className={styles.unit}>{elevationUnit(system)}</span>
		</p>
	);
}

function PlaceLine({ parts }: { parts: string[] }) {
	return (
		<p className={styles.place}>
			{parts.map((part, index) => (
				<Fragment key={`${index}:${part}`}>
					{index > 0 && ' '}
					<span className={styles.part}>
						{part}
						{index < parts.length - 1 && (
							<span className={styles.separator} aria-hidden="true">
								·
							</span>
						)}
					</span>
				</Fragment>
			))}
		</p>
	);
}

export function Facts({ children }: { children: ReactNode }) {
	return <dl className={styles.facts}>{children}</dl>;
}

export function Fact({ term, children }: { term: string; children: ReactNode }) {
	return (
		<div className={styles.fact}>
			<dt>{term}</dt>
			<dd>{children}</dd>
		</div>
	);
}
