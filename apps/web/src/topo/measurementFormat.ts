import { metersToFeet, type UnitSystem } from '../units/unitSystem';

// A mile is exactly 5,280 feet, so miles come from feet and agree with `KILOMETERS_PER_MILE`.
const FEET_PER_MILE = 5280;
const METERS_PER_KILOMETER = 1000;

/** A short distance is worded in the small unit until it would round to the large one. */
const SMALL_UNIT_LIMIT = 1000;

const grouped = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });

export interface MeasuredDistance {
	/** The figure, such as "12.3" or "850". */
	value: string;
	unit: 'm' | 'km' | 'ft' | 'mi';
	/** The distance as it is said aloud, such as "12.3 kilometers". */
	spoken: string;
}

/**
 * The distance in the reader's units, from the figure the measurement computed, which it leaves
 * as it is. Under a kilometer (a thousand feet) it is in meters (feet), rounded to the ten from a
 * hundred up; beyond that, two decimals under ten, one under a hundred, none from there. A figure
 * under one small unit is "less than 1" rather than a "0" that reads as the same place.
 */
export function describeMeasuredDistance(kilometers: number, system: UnitSystem): MeasuredDistance {
	const imperial = system === 'imperial';
	const small = imperial
		? metersToFeet(kilometers * METERS_PER_KILOMETER)
		: kilometers * METERS_PER_KILOMETER;
	const roundedSmall = roundSmall(small);

	if (roundedSmall < SMALL_UNIT_LIMIT) {
		const unit = imperial ? 'ft' : 'm';
		const words = imperial ? ['foot', 'feet'] : ['meter', 'meters'];

		return roundedSmall < 1
			? { value: '<1', unit, spoken: `less than 1 ${words[0]}` }
			: figure(roundedSmall, unit, words);
	}

	const large = imperial ? small / FEET_PER_MILE : kilometers;
	const unit = imperial ? 'mi' : 'km';
	const words = imperial ? ['mile', 'miles'] : ['kilometer', 'kilometers'];
	// The value rounds first, so a figure that rounds up into the next band is worded in it.
	const decimals = decimalsFor(roundTo(large, decimalsFor(large)));

	return figure(roundTo(large, decimals), unit, words, decimals);
}

function roundSmall(value: number): number {
	return value < 100 ? Math.round(value) : Math.round(value / 10) * 10;
}

function decimalsFor(value: number): number {
	return value < 10 ? 2 : value < 100 ? 1 : 0;
}

function roundTo(value: number, decimals: number): number {
	const scale = 10 ** decimals;

	return Math.round(value * scale) / scale;
}

function figure(
	value: number,
	unit: MeasuredDistance['unit'],
	words: readonly string[],
	decimals = 0
): MeasuredDistance {
	const text =
		decimals === 0
			? grouped.format(value)
			: value.toLocaleString('en-US', {
					minimumFractionDigits: decimals,
					maximumFractionDigits: decimals
				});

	return {
		value: text,
		unit,
		spoken: `${text} ${decimals === 0 && value === 1 ? words[0] : words[1]}`
	};
}
