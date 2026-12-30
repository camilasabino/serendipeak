import profiles from './profiles.json';

/** The catalog's cut west to east through a summit, 12 km wide and true to scale. */
export interface ReliefProfile {
	/** The ground's outline as path data in a box 120 units wide, so one unit is 100 m. */
	line: string;
	/** The box's height in the same units: from the highest point of the cut to a round level below it. */
	height: number;
	/** How far under the top of the cut its middle lies, in units of a box 400 wide. */
	summit: number;
}

// Drawn from the terrain model by scripts/relief/draw.py, for every mountain at once or for one. The
// version is part of the address because the files are cached for good.
const ROOT = '/relief/v1';
const PROFILES = profiles as Readonly<Record<string, ReliefProfile>>;

/** Undefined for a mountain nobody has drawn yet, whose page simply goes without. */
export function profileOf(slug: string): ReliefProfile | undefined {
	return Object.hasOwn(PROFILES, slug) ? PROFILES[slug] : undefined;
}

export function isDrawn(slug: string): boolean {
	return profileOf(slug) !== undefined;
}

/** The mountain from above in hachures, 720 px square, pale on black: laid over a ground with `screen`. */
export function planUrl(slug: string): string {
	return `${ROOT}/plan/${slug}.avif`;
}

/** The same drawing at 384 px, for cards. */
export function smallPlanUrl(slug: string): string {
	return `${ROOT}/small/${slug}.avif`;
}

/** What announces a place before its terrain or its map. */
export interface PlaceDrawing {
	/** The planet is drawn twice: as a globe for the globe, and on a flat sheet for the map. */
	subject: 'mountain' | 'globe' | 'sheet';
	/** In hachures, pale on black. */
	hachures: string;
	/** In contour lines, over nothing: what a map adds to the same ground. */
	contours?: string;
}

// Drawn by scripts/relief/planet.py.
const PLANET: readonly PlaceDrawing[] = [
	{ subject: 'globe', hachures: `${ROOT}/planet/globe.avif` },
	{
		subject: 'sheet',
		hachures: `${ROOT}/planet/sheet.avif`,
		contours: `${ROOT}/planet/contours.svg`
	}
];

/** The mountain's, for both views, or the planet's where there is no mountain or nobody has drawn it. */
export function drawingsOf(slug: string | undefined): readonly PlaceDrawing[] {
	return slug !== undefined && isDrawn(slug)
		? [
				{
					subject: 'mountain',
					hachures: planUrl(slug),
					contours: `${ROOT}/contours/${slug}.svg`
				}
			]
		: PLANET;
}

/** Everything a map's loader draws, to have it at hand before the map is asked for. */
export function mapDrawingUrls(slug: string | undefined): readonly string[] {
	return drawingsOf(slug).flatMap(({ hachures, contours }) =>
		contours === undefined ? [] : [hachures, contours]
	);
}

/** The profile with its verticals, one every 500 m. */
export function columnsUrl(slug: string): string {
	return `${ROOT}/columns/${slug}.svg`;
}
