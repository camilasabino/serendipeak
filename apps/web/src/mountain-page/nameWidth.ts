const NARROW = /[iljtfrI'.,/ ]/;
const WIDE = /[mwMW]/;
const CAPITAL = /\p{Lu}/u;

/** Past this width a name in one line would be set smaller than it reads well. */
const ONE_LINE_EMS = 10.1;
/** The estimate falls up to 4% short on some names. */
const MARGIN = 1.045;

/** Ems a text takes in the display face, a little over the real measure so a name never overflows. */
function ems(text: string): number {
	const sum = [...text].reduce((total, letter) => {
		if (WIDE.test(letter)) return total + 0.89;
		if (NARROW.test(letter)) return total + 0.34;
		return total + (CAPITAL.test(letter) ? 0.7 : 0.6);
	}, 0);

	return Number((sum * MARGIN).toFixed(2));
}

/**
 * How many ems wide a mountain's name is once set: in one line, or in the most even two when one line
 * would make it small. A title divides its width by this to be as large as the line allows.
 */
export function nameEms(name: string): number {
	const whole = ems(name);
	const words = name.split(/\s+/);
	if (whole <= ONE_LINE_EMS || words.length === 1) {
		return whole;
	}

	return Math.min(
		...words
			.slice(1)
			.map((_, index) =>
				Math.max(ems(words.slice(0, index + 1).join(' ')), ems(words.slice(index + 1).join(' ')))
			)
	);
}

/** A word this long would be cut in two at a phone's size, so the name is set smaller instead. */
export function hasLongWord(name: string): boolean {
	return name.split(/\s+/).some((word) => word.length > 10);
}
