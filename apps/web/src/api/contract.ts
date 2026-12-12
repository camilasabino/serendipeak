import type { Locale } from '../i18n/locales';

export interface Coordinates {
	latitude: number;
	longitude: number;
}

export interface MountainImage {
	url: string;
	thumbnailUrl?: string;
	width?: number;
	height?: number;
	author: string;
	license?: string;
	licenseUrl?: string;
	sourcePageUrl?: string;
}

export interface MountainSources {
	osm?: string;
	wikidata?: string;
}

export interface CameraFraming {
	x: number;
	y: number;
}

export interface MountainCamera {
	headingDegrees: number;
	pitchDegrees: number;
	rangeMeters: number;
	framing?: CameraFraming;
}

export interface Continent {
	code: string;
	name: string;
}

export interface Country {
	code: string;
	name: string;
}

/** The definite articles a Spanish region name can take inside a sentence. */
export const REGION_ARTICLES = ['el', 'la', 'los', 'las'] as const;

export type RegionArticle = (typeof REGION_ARTICLES)[number];

export interface RegionReference {
	slug: string;
	name: string;
	/** The article the name takes inside a sentence; only with a name read in a locale that has one. */
	article?: RegionArticle;
}

export interface Region extends RegionReference {
	ancestors: RegionReference[];
}

/** The editorial texts that can fall back to English inside a translated mountain document. */
export type FallbackField = 'summary' | 'description';

/** An editorial text of a mountain a translation can be written for. */
export type TranslatedField = 'name' | FallbackField;

/**
 * What a reviewer of a saved translation draft is told besides the document itself, which only the
 * private translation preview carries: the fields the page shows in English because the draft has
 * no text for them, those shown from the draft but written against older English, and those the
 * draft holds although the English no longer has them, so the page leaves them out.
 */
export interface TranslationPreviewNotes {
	locale: Locale;
	inEnglish: TranslatedField[];
	needingReview: TranslatedField[];
	withoutEnglish: TranslatedField[];
}

/**
 * The members a document read in a named locale adds. `contentLocale` is the language its editorial
 * text is actually in: the requested one when a translation is published, English otherwise.
 * Documents read without a locale (English pages) never carry it.
 */
interface Localized {
	contentLocale?: Locale;
}

export interface Mountain extends Localized {
	id: string;
	slug: string;
	name: string;
	coordinates: Coordinates;
	elevationMeters: number;
	continent: Continent;
	countries: Country[];
	region: Region | null;
	summary?: string;
	/** Plain text; paragraphs are separated by an empty line. */
	description?: string;
	camera?: MountainCamera;
	primaryImage?: MountainImage;
	sources?: MountainSources;
	/** Texts served in English inside a translated document: English written after the translation. */
	fallbackFields?: FallbackField[];
	/** Present only in a private translation preview. */
	translationPreview?: TranslationPreviewNotes;
}

/** The part of a mountain that names and locates it, served for every active mountain at once. */
export interface MountainIndexEntry extends Localized {
	slug: string;
	name: string;
	coordinates: Coordinates;
	elevationMeters: number;
	continent: Continent;
	countries: Country[];
	region: Region | null;
	/** Other names that find this mountain, such as the English one beside a translated name. */
	searchNames?: string[];
}

export interface DailyMountain {
	date: string;
	mountain: Mountain;
}

/** A discovered mountain as the archive shows it: only what names and places it. */
export interface ArchivedMountain extends Localized {
	slug: string;
	name: string;
	continent: Continent;
	countries: Country[];
}

export interface PastDiscovery {
	/** The UTC calendar date, YYYY-MM-DD. */
	date: string;
	/** Null when the mountain is no longer listed: the day stays in the archive, the mountain does not. */
	mountain: ArchivedMountain | null;
}

export interface PastDiscoveriesPage {
	/** Newest first. Only days with a recorded discovery appear. */
	discoveries: PastDiscovery[];
	/** The cursor of the next, older page; null on the oldest one. */
	nextBefore: string | null;
}

export type ApiError = { kind: 'api-error'; status: number };

export type Unreachable = { kind: 'unreachable' };

export type MountainResult =
	{ kind: 'found'; mountain: Mountain } | { kind: 'not-found' } | ApiError | Unreachable;

export type DailyMountainResult =
	| { kind: 'found'; daily: DailyMountain }
	| { kind: 'no-eligible-mountains' }
	| ApiError
	| Unreachable;

export type RandomMountainResult =
	| { kind: 'found'; mountain: Mountain }
	| { kind: 'no-eligible-mountains' }
	| ApiError
	| Unreachable;

export type MountainIndexResult =
	{ kind: 'found'; mountains: MountainIndexEntry[] } | ApiError | Unreachable;

export type PastDiscoveriesResult =
	| { kind: 'found'; page: PastDiscoveriesPage }
	| { kind: 'invalid-cursor' }
	| ApiError
	| Unreachable;
