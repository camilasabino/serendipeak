import type { ArchivedMountain, PastDiscovery } from '../api/contract';
import { distinctCountryNames, formatCountries } from '../mountain-page/format';

export interface ArchiveDay {
	/** YYYY-MM-DD, for the time element and as a key. */
	date: string;
	dayOfMonth: string;
	weekday: string;
	/** The whole date, weekday included, for assistive technology. */
	fullDate: string;
	mountain: ArchivedMountain | null;
}

export interface ArchiveMonth {
	/** YYYY-MM. */
	key: string;
	label: string;
	days: ArchiveDay[];
}

// Every date is a UTC calendar date and is formatted in UTC, so a label never moves to the day
// before or after in the reader's own time zone, and the server and the browser agree.
const MONTH = new Intl.DateTimeFormat('en-GB', {
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});
const WEEKDAY = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
const FULL_DATE = new Intl.DateTimeFormat('en-GB', {
	weekday: 'long',
	day: 'numeric',
	month: 'long',
	year: 'numeric',
	timeZone: 'UTC'
});

function utcDate(isoDate: string): Date {
	const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number];

	return new Date(Date.UTC(year, month - 1, day));
}

function toDay({ date, mountain }: PastDiscovery): ArchiveDay {
	const instant = utcDate(date);

	return {
		date,
		dayOfMonth: String(instant.getUTCDate()),
		weekday: WEEKDAY.format(instant),
		fullDate: FULL_DATE.format(instant),
		mountain
	};
}

/** Consecutive discoveries of the same month, in the order given (newest first). */
export function groupByMonth(discoveries: readonly PastDiscovery[]): ArchiveMonth[] {
	const months: ArchiveMonth[] = [];

	for (const discovery of discoveries) {
		const key = discovery.date.slice(0, 7);
		let month = months.at(-1);
		if (month?.key !== key) {
			month = { key, label: MONTH.format(utcDate(`${key}-01`)), days: [] };
			months.push(month);
		}
		month.days.push(toDay(discovery));
	}

	return months;
}

/** Where a mountain is: its countries, or its continent when no country says more. */
export function placeOfArchived({ continent, countries }: ArchivedMountain): string {
	const names = distinctCountryNames(continent, countries);

	return names.length > 0 ? formatCountries(names) : continent.name;
}
