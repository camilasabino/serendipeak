import type { ArchivedMountain, PastDiscovery } from '../api/contract';
import type { Catalog } from '../i18n/catalog';
import { DEFAULT_LOCALE, type Locale } from '../i18n/locales';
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
interface DateFormats {
	month: Intl.DateTimeFormat;
	weekday: Intl.DateTimeFormat;
	fullDate: Intl.DateTimeFormat;
}

function dateFormats(tag: string): DateFormats {
	return {
		month: new Intl.DateTimeFormat(tag, { month: 'long', year: 'numeric', timeZone: 'UTC' }),
		weekday: new Intl.DateTimeFormat(tag, { weekday: 'short', timeZone: 'UTC' }),
		fullDate: new Intl.DateTimeFormat(tag, {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		})
	};
}

const DATE_FORMATS: Catalog<DateFormats> = { en: dateFormats('en-GB'), es: dateFormats('es') };

function utcDate(isoDate: string): Date {
	const [year, month, day] = isoDate.split('-').map(Number) as [number, number, number];

	return new Date(Date.UTC(year, month - 1, day));
}

function toDay({ date, mountain }: PastDiscovery, formats: DateFormats): ArchiveDay {
	const instant = utcDate(date);

	return {
		date,
		dayOfMonth: String(instant.getUTCDate()),
		weekday: formats.weekday.format(instant),
		fullDate: formats.fullDate.format(instant),
		mountain
	};
}

/** Consecutive discoveries of the same month, in the order given (newest first). */
export function groupByMonth(
	discoveries: readonly PastDiscovery[],
	locale: Locale = DEFAULT_LOCALE
): ArchiveMonth[] {
	const formats = DATE_FORMATS[locale];
	const months: ArchiveMonth[] = [];

	for (const discovery of discoveries) {
		const key = discovery.date.slice(0, 7);
		let month = months.at(-1);
		if (month?.key !== key) {
			month = { key, label: formats.month.format(utcDate(`${key}-01`)), days: [] };
			months.push(month);
		}
		month.days.push(toDay(discovery, formats));
	}

	return months;
}

/** Where a mountain is: its countries, or its continent when no country says more. */
export function placeOfArchived(
	{ continent, countries }: ArchivedMountain,
	locale: Locale = DEFAULT_LOCALE
): string {
	const names = distinctCountryNames(continent, countries);

	return names.length > 0 ? formatCountries(names, locale) : continent.name;
}
