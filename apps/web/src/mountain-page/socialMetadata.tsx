import type { ReactElement } from 'react';
import type { Mountain } from '../api/contract';
import { mountainHref } from '../explore/navigate';
import { formatElevation } from '../formatElevation';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { localizedPath } from '../i18n/paths';
import { socialPhotographUrl } from '../media/socialPhotograph';
import { photoAlt } from '../media/primaryPhoto';
import { localizedUrl, type LanguageAlternate } from '../seo/languageLinks';
import type { MountainPageModel } from './applyPageLoad';
import { formatCountries, formatRegion } from './format';
import { METADATA_COPY } from './metadataCopy';
import { PAGE_COPY, SITE_NAME } from './pageCopy';
import type { MountainShare } from './shareLink';

export const HOME_PATH = '/';
// Search engines and preview scrapers cache an image by its URL, so changed artwork needs a new
// `-vN` name, and next.config.ts sends the former one to it. The unversioned file stays published:
// the deployment health check requests it.
export const BRAND_IMAGE_PATH = '/brand/serendipeak-mark-v3.png';
export const MOUNTAIN_CARD_PATH = '/brand/serendipeak-mountain-social-v3.png';
const BRAND_IMAGE_SIZE = 1200;
const MOUNTAIN_CARD_WIDTH = 1200;
const MOUNTAIN_CARD_HEIGHT = 630;
const MAX_DESCRIPTION_LENGTH = 200;

// Open Graph names a language with its territory. Spanish is written for every Spanish-speaking
// reader, and the one Latin American code the protocol lists is the neutral choice.
const OPEN_GRAPH_LOCALES: Readonly<Record<Locale, string>> = { en: 'en_US', es: 'es_LA' };

export interface SocialImage {
	url: string;
	alt: string;
	width?: number;
	height?: number;
	/** A wide 1.91:1 image, as opposed to the square brand mark. */
	wide: boolean;
}

/** What a page tells search engines and link previews about itself. */
export interface SocialDescriptor {
	title: string;
	description: string;
	canonicalUrl: string | null;
	image: SocialImage | null;
}

export function mountainDescription(mountain: Mountain, locale: Locale = DEFAULT_LOCALE): string {
	const summary = mountain.summary?.replace(/\s+/g, ' ').trim();
	if (summary) {
		return truncate(summary);
	}

	const place = mountain.region
		? formatRegion(mountain.region)
		: mountain.countries.length > 0
			? formatCountries(
					mountain.countries.map((country) => country.name),
					locale
				)
			: mountain.continent.name;

	return METADATA_COPY[locale].fallbackDescription(
		mountain.name,
		formatElevation(mountain.elevationMeters, 'metric', locale),
		place
	);
}

function truncate(text: string): string {
	if (text.length <= MAX_DESCRIPTION_LENGTH) {
		return text;
	}

	const cut = text.slice(0, MAX_DESCRIPTION_LENGTH - 1);
	const boundary = cut.lastIndexOf(' ');

	return `${(boundary > 0 ? cut.slice(0, boundary) : cut).replace(/[\s.,;:]+$/, '')}…`;
}

// A shared link names the page in the language it is read in, so whoever opens it lands on it.
export function mountainShare(
	slug: string,
	origin: string | null,
	locale: Locale = DEFAULT_LOCALE
): MountainShare {
	return {
		path: localizedPath(mountainHref(slug), locale),
		canonicalUrl: mountainCanonicalUrl(slug, origin, locale)
	};
}

export function mountainCanonicalUrl(
	slug: string,
	origin: string | null,
	locale: Locale = DEFAULT_LOCALE
): string | null {
	return absolute(origin, mountainHref(slug), locale);
}

function absolute(origin: string | null, path: string, locale: Locale): string | null {
	return origin === null ? null : localizedUrl(origin, path, locale);
}

function brandImage(origin: string | null, locale: Locale): SocialImage | null {
	const url = absolute(origin, BRAND_IMAGE_PATH, DEFAULT_LOCALE);

	return url === null
		? null
		: {
				url,
				alt: METADATA_COPY[locale].brandImageAlt,
				width: BRAND_IMAGE_SIZE,
				height: BRAND_IMAGE_SIZE,
				wide: false
			};
}

function mountainCard(origin: string | null, locale: Locale): SocialImage | null {
	const url = absolute(origin, MOUNTAIN_CARD_PATH, DEFAULT_LOCALE);

	return url === null
		? null
		: {
				url,
				alt: METADATA_COPY[locale].mountainCardAlt,
				width: MOUNTAIN_CARD_WIDTH,
				height: MOUNTAIN_CARD_HEIGHT,
				wide: true
			};
}

// The canonical is the permanent address from the API's current slug, so a historical alias and
// any query string never leak into it.
function mountainDescriptor(
	mountain: Mountain,
	origin: string | null,
	locale: Locale
): SocialDescriptor {
	const photograph = socialPhotographUrl(mountain.primaryImage);

	return {
		title: `${mountain.name} (${formatElevation(mountain.elevationMeters, 'metric', locale)})`,
		description: mountainDescription(mountain, locale),
		canonicalUrl: mountainCanonicalUrl(mountain.slug, origin, locale),
		image: photograph
			? { url: photograph, alt: photoAlt(mountain.name, locale), wide: true }
			: mountainCard(origin, locale)
	};
}

/** A page about the site rather than about one mountain, previewed with the brand mark. */
export function sitePageDescriptor(
	page: { path: string; title: string; description: string },
	origin: string | null,
	locale: Locale
): SocialDescriptor {
	return {
		title: page.title,
		description: page.description,
		canonicalUrl: absolute(origin, page.path, locale),
		image: brandImage(origin, locale)
	};
}

// The daily page names the site, not the day's mountain: a link preview is cached by social
// platforms for far longer than the mountain stays featured.
function homeDescriptor(origin: string | null, locale: Locale): SocialDescriptor {
	return sitePageDescriptor(
		{ path: HOME_PATH, title: SITE_NAME, description: PAGE_COPY[locale].description },
		origin,
		locale
	);
}

/** Previews and failed loads publish nothing: they are private or not pages at all. */
export function socialDescriptorFor(
	model: MountainPageModel,
	origin: string | null,
	locale: Locale = DEFAULT_LOCALE
): SocialDescriptor | null {
	switch (model.kind) {
		case 'mountain':
			return model.preview ? null : mountainDescriptor(model.mountain, origin, locale);
		case 'daily':
			return homeDescriptor(origin, locale);
		case 'error':
			return null;
	}
}

// Every tag has a key so that navigating between pages replaces the previous page's tags. The
// alternates are the page's equivalents in other languages, which the preview scrapers read as the
// other languages the page is offered in.
export function socialTags(
	descriptor: SocialDescriptor,
	locale: Locale = DEFAULT_LOCALE,
	alternates: readonly LanguageAlternate[] = []
): ReactElement[] {
	const { title, description, canonicalUrl, image } = descriptor;
	const tags: ReactElement[] = [
		<meta key="description" name="description" content={description} />,
		<meta key="og:type" property="og:type" content="website" />,
		<meta key="og:site_name" property="og:site_name" content={SITE_NAME} />,
		<meta key="og:locale" property="og:locale" content={OPEN_GRAPH_LOCALES[locale]} />,
		<meta key="og:title" property="og:title" content={title} />,
		<meta key="og:description" property="og:description" content={description} />,
		<meta
			key="twitter:card"
			name="twitter:card"
			content={image?.wide ? 'summary_large_image' : 'summary'}
		/>,
		<meta key="twitter:title" name="twitter:title" content={title} />,
		<meta key="twitter:description" name="twitter:description" content={description} />
	];

	for (const { hrefLang } of alternates) {
		if (hrefLang !== 'x-default' && hrefLang !== locale) {
			tags.push(
				<meta
					key={`og:locale:alternate:${hrefLang}`}
					property="og:locale:alternate"
					content={OPEN_GRAPH_LOCALES[hrefLang]}
				/>
			);
		}
	}

	if (canonicalUrl) {
		tags.push(
			<link key="canonical" rel="canonical" href={canonicalUrl} />,
			<meta key="og:url" property="og:url" content={canonicalUrl} />
		);
	}

	if (image) {
		tags.push(
			<meta key="og:image" property="og:image" content={image.url} />,
			<meta key="og:image:alt" property="og:image:alt" content={image.alt} />,
			<meta key="twitter:image" name="twitter:image" content={image.url} />,
			<meta key="twitter:image:alt" name="twitter:image:alt" content={image.alt} />
		);
		if (image.width && image.height) {
			tags.push(
				<meta key="og:image:width" property="og:image:width" content={String(image.width)} />,
				<meta key="og:image:height" property="og:image:height" content={String(image.height)} />
			);
		}
	}

	return tags;
}
