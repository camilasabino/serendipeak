import type { Coordinates } from '../api/contract';
import { formatElevation, formatElevationValue } from '../formatElevation';
import { HEMISPHERE_LETTERS } from '../i18n/hemispheres';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
import { METERS_PER_FOOT, type UnitSystem } from '../units/unitSystem';
import { INSPECTION_COPY } from './inspectionCopy';

const DECIMALS = 5;

export interface FormattedCoordinates {
	/** Signed decimal degrees to five places, such as "-32.65321". */
	latitude: string;
	longitude: string;
	/** The same figure as read on the card, with its hemisphere: "32.65321° S". */
	latitudeLabel: string;
	longitudeLabel: string;
	/** What the clipboard receives: latitude, longitude, as the reader would type them into a search. */
	copy: string;
	/** The position as it is said aloud. */
	spoken: string;
}

/**
 * A position worded for display and copying. Only the words are rounded: the place itself keeps
 * every digit it was given. Five places is about a meter of ground, a figure of the position and
 * not of how accurately the map or its terrain data place the ground there.
 *
 * `toFixed` writes a period whatever the browser's locale, and a value that rounds to zero is
 * written without a sign, so no place reads "-0.00000". The figures are written the same in every
 * language; the hemisphere letters and the spoken form follow the reader's.
 */
export function formatCoordinates(
	{ latitude, longitude }: Coordinates,
	locale: Locale = DEFAULT_LOCALE
): FormattedCoordinates {
	const lat = fixed(latitude);
	// The map holds [-180, 180): a longitude that rounds up to 180 is the meridian at -180.
	const lng = fixed(longitude) === '180.00000' ? '-180.00000' : fixed(longitude);
	const copy = INSPECTION_COPY[locale];
	const { north, south, east, west } = copy.hemispheres;
	const letters = HEMISPHERE_LETTERS[locale];

	return {
		latitude: lat,
		longitude: lng,
		latitudeLabel: labelled(lat, letters.north, letters.south),
		longitudeLabel: labelled(lng, letters.east, letters.west),
		copy: `${lat}, ${lng}`,
		spoken: copy.spokenPosition(said(lat, north, south, locale), said(lng, east, west, locale))
	};
}

function fixed(value: number): string {
	const text = value.toFixed(DECIMALS);

	return /^-0\.0+$/.test(text) ? text.slice(1) : text;
}

// The equator and the antimeridian belong to no hemisphere, as on the mountain page.
function labelled(text: string, positive: string, negative: string): string {
	const magnitude = text.replace('-', '');
	if (Number(magnitude) === 0 || Number(magnitude) === 180) {
		return `${magnitude}°`;
	}

	return `${magnitude}° ${text.startsWith('-') ? negative : positive}`;
}

// A hyphen is read as "dash" or skipped by some screen readers; the hemisphere is worded instead.
function said(text: string, positive: string, negative: string, locale: Locale): string {
	const magnitude = text.replace('-', '');
	const degrees = INSPECTION_COPY[locale].degrees(magnitude);
	if (Number(magnitude) === 0 || Number(magnitude) === 180) {
		return degrees;
	}

	return `${degrees} ${text.startsWith('-') ? negative : positive}`;
}

// A digital elevation model is good to a few meters on open ground and worse on a steep summit,
// so the figure is kept to what that supports: the nearest 5 m, or 10 ft.
const ELEVATION_STEP: Record<UnitSystem, number> = { metric: 5, imperial: 10 };

export interface FormattedTerrainElevation {
	/** The figure and its unit as read on the card: "2,990 m" or "9,810 ft". */
	text: string;
	/** The same, as it is said aloud. */
	spoken: string;
}

/**
 * A terrain height worded for display, from meters in whichever unit the reader has chosen. It
 * rounds to the nearest step of that unit and never writes "-0", so the same height reads the same
 * whenever the units are switched back and forth, and no lookup is needed to reword it.
 */
export function formatTerrainElevation(
	meters: number,
	system: UnitSystem,
	locale: Locale = DEFAULT_LOCALE
): FormattedTerrainElevation {
	const stepMeters = ELEVATION_STEP[system] * (system === 'imperial' ? METERS_PER_FOOT : 1);
	// Adding zero turns a rounded -0 into 0.
	const rounded = Math.round(meters / stepMeters) * stepMeters + 0;
	const figure = formatElevationValue(rounded, system, locale);
	const copy = INSPECTION_COPY[locale];

	return {
		text: formatElevation(rounded, system, locale),
		spoken: copy.spokenElevation(figure.replace('-', copy.minus), system)
	};
}
