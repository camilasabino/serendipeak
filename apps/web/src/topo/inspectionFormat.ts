import type { Coordinates } from '../api/contract';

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
 * written without a sign, so no place reads "-0.00000".
 */
export function formatCoordinates({ latitude, longitude }: Coordinates): FormattedCoordinates {
	const lat = fixed(latitude);
	// The map holds [-180, 180): a longitude that rounds up to 180 is the meridian at -180.
	const lng = fixed(longitude) === '180.00000' ? '-180.00000' : fixed(longitude);

	return {
		latitude: lat,
		longitude: lng,
		latitudeLabel: labelled(lat, 'N', 'S'),
		longitudeLabel: labelled(lng, 'E', 'W'),
		copy: `${lat}, ${lng}`,
		spoken: `latitude ${said(lat, 'north', 'south')}, longitude ${said(lng, 'east', 'west')}`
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
function said(text: string, positive: string, negative: string): string {
	const magnitude = text.replace('-', '');
	if (Number(magnitude) === 0 || Number(magnitude) === 180) {
		return `${magnitude} degrees`;
	}

	return `${magnitude} degrees ${text.startsWith('-') ? negative : positive}`;
}
